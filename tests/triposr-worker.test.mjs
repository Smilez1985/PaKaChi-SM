import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readlinkSync} from 'node:fs';
import {mkdtemp,writeFile,chmod,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createTripoSRWorker,isolationLaunch} from '../server/local/triposr-worker.mjs';

test('reserves the persistent worker while startup is pending',async()=>{
 const worker=createTripoSRWorker({workspace:process.cwd()});
 const first=worker.run({image:'input.png',outputDir:'output'});
 await assert.rejects(worker.run({image:'second.png',outputDir:'second'}),/worker is busy/);
 await assert.rejects(first,/configuration is incomplete/);
 await worker.stop();
});

test('failed isolation configuration leaves the worker stopped and retryable',async()=>{
 const previous=process.env.PAKACHI_TRIPOSR_NETWORK_MODE;
 process.env.PAKACHI_TRIPOSR_NETWORK_MODE='invalid-mode';
 const worker=createTripoSRWorker({python:process.execPath,repo:process.cwd(),assets:process.cwd(),workspace:process.cwd()});
 try{
  await assert.rejects(worker.start(),/Unknown TripoSR network mode/);
  assert.equal(worker.state,'stopped');
  assert.equal(worker.running,false);
  assert.equal(worker.isolation,null);
  await assert.rejects(worker.start(),/Unknown TripoSR network mode/);
  assert.equal(worker.state,'stopped');
 }finally{
  if(previous===undefined)delete process.env.PAKACHI_TRIPOSR_NETWORK_MODE;
  else process.env.PAKACHI_TRIPOSR_NETWORK_MODE=previous;
  await worker.stop();
 }
});

test('isolated launcher probes namespace and wraps Python without direct fallback',()=>{
 const calls=[];
 const probe=(...args)=>{calls.push(args);return {status:0};};
 const launch=isolationLaunch('/opt/python',['worker.py','--device','cpu'],{mode:'isolated',platform:'linux',probe});
 assert.deepEqual(calls,[['unshare',['--net','--','true'],{stdio:'ignore',timeout:10000}]]);
 assert.deepEqual(launch,{command:'unshare',args:['--net','--','/opt/python','worker.py','--device','cpu'],mode:'linux-network-namespace'});
 for(const result of [{status:1},{status:null,error:new Error('unavailable')}]){
  assert.throws(()=>isolationLaunch('/opt/python',[],{mode:'isolated',platform:'linux',probe:()=>result}),/namespace unavailable/);
 }
 assert.throws(()=>isolationLaunch('/opt/python',[],{mode:'isolated',platform:'win32',probe:()=>{throw Error('must not run');}}),/unavailable on this platform/);
});

test('legacy launcher is explicit and does not probe',()=>{
 const args=['worker.py'];
 const launch=isolationLaunch('python',args,{mode:'legacy',platform:'linux',probe:()=>{throw Error('must not run');}});
 assert.deepEqual(launch,{command:'python',args,mode:'application-only'});
 assert.throws(()=>isolationLaunch('python',args,{mode:'invalid'}),/Unknown TripoSR network mode/);
});

test('Linux network namespace is inherited by a spawned child', {skip:process.env.PAKACHI_TEST_TRIPOSR_NAMESPACE!=='1'?'requires explicit Linux namespace integration environment':false},()=>{
 assert.equal(process.platform,'linux','namespace integration requires Linux');
 const hostNamespace=readlinkSync('/proc/self/ns/net');
 const childScript=String.raw`
  const fs=require('node:fs');
  const actual=fs.readlinkSync('/proc/self/ns/net');
  if(actual!==process.env.PAKACHI_EXPECTED_NETNS||actual===process.env.PAKACHI_HOST_NETNS)process.exit(2);
 `;
 const parentScript=String.raw`
  const fs=require('node:fs');
  const {spawnSync}=require('node:child_process');
  const expected=fs.readlinkSync('/proc/self/ns/net');
  if(expected===process.env.PAKACHI_HOST_NETNS)process.exit(3);
  const result=spawnSync(process.execPath,['-e',${JSON.stringify(childScript)}],{
   env:{...process.env,PAKACHI_EXPECTED_NETNS:expected},stdio:'inherit'
  });
  process.exit(result.status===0?0:1);
 `;
 const result=spawnSync('unshare',['--net','--',process.execPath,'-e',parentScript],{
  encoding:'utf8',timeout:15000,
  env:{...process.env,PAKACHI_HOST_NETNS:hostNamespace}
 });
 assert.ifError(result.error);
 assert.equal(result.status,0,result.stderr||'network namespace was not isolated or inherited by the child');
});

test('Linux namespace has no route for reserved TCP, UDP and DNS destinations',{skip:process.env.PAKACHI_TEST_TRIPOSR_NAMESPACE!=='1'?'requires explicit Linux namespace integration environment':false},()=>{
 assert.equal(process.platform,'linux');
 const script=String.raw`
 const fs=require('node:fs'),net=require('node:net'),dgram=require('node:dgram'),dns=require('node:dns').promises;
 const routes=fs.readFileSync('/proc/net/route','utf8').trim().split('\n').slice(1);
 if(routes.length)throw Error('unexpected IPv4 route');
 const host='192.0.2.1';
 const tcp=()=>new Promise((resolve,reject)=>{const s=net.connect({host,port:443});s.setTimeout(1500,()=>{s.destroy();reject(Error('TCP timeout is not proof of isolation'));});s.once('connect',()=>{s.destroy();reject(Error('TCP unexpectedly connected'));});s.once('error',e=>{s.destroy();if(['ENETUNREACH','EHOSTUNREACH'].includes(e.code))resolve();else reject(e);});});
 // A successful UDP send callback means only local queue acceptance, not delivery.
 const udp=()=>new Promise((resolve,reject)=>{const s=dgram.createSocket('udp4');s.once('error',e=>{s.close();if(['ENETUNREACH','EHOSTUNREACH'].includes(e.code))resolve();else reject(e);});s.send(Buffer.from([0]),53,host,e=>{s.close();if(e&&!['ENETUNREACH','EHOSTUNREACH'].includes(e.code))reject(e);else resolve();});});
 const resolver=new dns.Resolver({timeout:500,tries:1});resolver.setServers([host]);
 Promise.all([tcp(),udp(),resolver.resolve4('example.test').then(()=>{throw Error('DNS unexpectedly resolved');},e=>{if(!['ETIMEOUT','ECONNREFUSED','ENOTFOUND','ESERVFAIL'].includes(e.code))throw e;})]).catch(e=>{console.error(e);process.exitCode=2;});
 `;
 const result=spawnSync('unshare',['--net','--',process.execPath,'-e',script],{encoding:'utf8',timeout:15000});
 assert.ifError(result.error);
 assert.equal(result.status,0,result.stderr||'reserved network route test failed');
});

test('stop escalates to SIGKILL when a real worker ignores SIGTERM',{skip:process.platform==='win32'?'requires POSIX executable and signals':false,timeout:15000},async()=>{
 const dir=await mkdtemp(join(tmpdir(),'pakachi-worker-stop-'));
 const executable=join(dir,'worker');
 let worker,pid;
 try{
  await writeFile(executable,'#!'+process.execPath+'\nprocess.on("SIGTERM",()=>{});process.stdin.resume();setInterval(()=>{},1000);console.log(JSON.stringify({type:"ready",pid:process.pid}));\n');
  await chmod(executable,0o700);
  worker=createTripoSRWorker({python:executable,repo:dir,assets:dir,workspace:dir,startupTimeout:3000});
  const ready=await worker.start();
  pid=ready.pid;
  assert.ok(Number.isInteger(pid)&&pid>0);
  assert.equal(worker.running,true);
  const started=Date.now();
  await worker.stop();
  assert.ok(Date.now()-started>=6000,'worker exited before SIGKILL escalation');
  assert.equal(worker.running,false);
  assert.equal(worker.isolation,null);
  assert.throws(()=>process.kill(pid,0),{code:'ESRCH'});
 }finally{
  if(pid){try{process.kill(pid,'SIGKILL');}catch{}}
  await rm(dir,{recursive:true,force:true});
 }
});
