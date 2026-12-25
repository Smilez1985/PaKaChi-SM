import test from 'node:test';
import assert from 'node:assert/strict';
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
