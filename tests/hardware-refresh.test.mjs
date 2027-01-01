import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdir,mkdtemp,rm,stat,utimes,writeFile} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {refreshPaKaChiHardware,stableProfile} from '../scripts/hardware/refresh-inventory.mjs';
const profile={schema:1,os:'linux',arch:'x64',cpu:'CPU',cpuCores:4,ramBytes:100,gpus:[],supportsCuda:null,supportsRocm:null,supportsMetal:false,cpuFlags:[],warnings:[]};
test('unchanged startup uses signature without full probe',async t=>{const root=await mkdtemp(join(tmpdir(),'pk-sign-'));t.after(()=>rm(root,{recursive:true,force:true}));const calls=[];const probe=async({signature})=>{calls.push(signature);return {available:true,hardware:profile};};const readDynamicMetrics=async()=>({sampledAt:new Date().toISOString(),gpus:[]});await refreshPaKaChiHardware({root,probe,readDynamicMetrics});await refreshPaKaChiHardware({root,probe,readDynamicMetrics});assert.deepEqual(calls,[true,false,true]);});
test('volatile GPU memory is excluded from signature comparison',()=>{const p={...profile,gpus:[{name:'GPU',freeVramBytes:1}]};assert.deepEqual(stableProfile(p),stableProfile({...p,gpus:[{name:'GPU',freeVramBytes:2}]}));});

test('unchanged hardware refreshes volatile metrics independently',async t=>{const root=await mkdtemp(join(tmpdir(),'pk-dyn-'));t.after(()=>rm(root,{recursive:true,force:true}));let free=10,full=0;const gpu={vendor:'nvidia',name:'GPU',deviceId:'GPU-1',discrete:true,unified:false,vramBytes:100,freeVramBytes:99,driverVersion:'1'};const probe=async({signature})=>{if(!signature)full++;return {available:true,hardware:{...profile,gpus:[gpu]}};};const readDynamicMetrics=async()=>({sampledAt:new Date().toISOString(),gpus:[{key:'nvidia|GPU|GPU-1|100',freeVramBytes:free}]});await refreshPaKaChiHardware({root,probe,readDynamicMetrics});free=3;const result=await refreshPaKaChiHardware({root,probe,readDynamicMetrics});assert.equal(full,1);assert.equal(result.dynamic.gpus[0].freeVramBytes,3);});

test('concurrent hardware probe is rejected immediately',async t=>{
 const root=await mkdtemp(join(tmpdir(),'pk-lock-exclusive-'));t.after(()=>rm(root,{recursive:true,force:true}));
 const {refreshHardwareInventory}=await import('../scripts/hardware/inventory.mjs');
 let full=0,started;const probeStarted=new Promise(resolve=>{started=resolve;});
 const options={root,readSignature:async()=>profile,probe:async()=>{full++;started();await new Promise(r=>setTimeout(r,250));return profile;}};
 const first=refreshHardwareInventory(options);await probeStarted;
 await assert.rejects(refreshHardwareInventory(options),/Hardware-Probe läuft bereits/);
 await first;assert.equal(full,1);
});
test('an old lock file without an OS lock does not block the next refresh',async t=>{
 const root=await mkdtemp(join(tmpdir(),'pk-dead-lock-'));t.after(()=>rm(root,{recursive:true,force:true}));
 const lock=join(root,'.pakachi','locks','hardware-inventory.lock');await mkdir(join(root,'.pakachi','locks'),{recursive:true});
 await writeFile(lock,'stale lock-file bytes');
 const old=new Date(Date.now()-10000);await utimes(lock,old,old);
 const {refreshHardwareInventory}=await import('../scripts/hardware/inventory.mjs');
 const result=await refreshHardwareInventory({root,readSignature:async()=>profile,probe:async()=>profile});
 assert.equal(result.probeRefreshed,true);
});
test('an active OS lock cannot be evicted because its lock file is old',async t=>{
 const root=await mkdtemp(join(tmpdir(),'pk-live-lock-'));t.after(()=>rm(root,{recursive:true,force:true}));
 const {refreshHardwareInventory}=await import('../scripts/hardware/inventory.mjs');
 const moduleUrl=new URL('../scripts/hardware/inventory.mjs',import.meta.url).href;
 const script=`import {refreshHardwareInventory} from ${JSON.stringify(moduleUrl)};
 const profile=${JSON.stringify(profile)};
 await refreshHardwareInventory({root:process.argv[1],readSignature:async()=>profile,probe:async()=>{process.stdout.write('PROBE_STARTED\\n');await new Promise(()=>{});}});`;
 const child=spawn(process.execPath,['--input-type=module','-e',script,root],{stdio:['ignore','pipe','pipe']});
 t.after(()=>{if(child.exitCode===null&&child.signalCode===null)child.kill('SIGKILL');});
 let stderr='';child.stderr.on('data',chunk=>{stderr+=chunk;});
 await Promise.race([new Promise((resolve,reject)=>{let output='';child.stdout.on('data',chunk=>{output+=chunk;if(output.includes('PROBE_STARTED'))resolve();});child.once('exit',()=>reject(new Error('child exited before probe: '+stderr)));}),new Promise((_,reject)=>setTimeout(()=>reject(new Error('child did not enter probe: '+stderr)),5000))]);
 const lock=join(root,'.pakachi','locks','hardware-inventory.lock');const old=new Date(Date.now()-10000);await utimes(lock,old,old);
 await assert.rejects(refreshHardwareInventory({root,readSignature:async()=>profile,probe:async()=>profile}),/Hardware-Probe läuft bereits/);
 const lockState=await stat(lock);assert.equal(lockState.isFile(),true);assert.ok(Math.abs(lockState.mtimeMs-old.getTime())<2000);
 child.kill('SIGKILL');await new Promise(resolve=>child.once('exit',resolve));
});

test('refresh entry points share the same OS lock and central inventory',async t=>{
 const root=await mkdtemp(join(tmpdir(),'pk-shared-inventory-lock-'));t.after(()=>rm(root,{recursive:true,force:true}));
 const {refreshHardwareInventory,readHardwareInventory}=await import('../scripts/hardware/inventory.mjs');
 let enterProbe,releaseProbe;
 const entered=new Promise(resolve=>{enterProbe=resolve;});
 const gate=new Promise(resolve=>{releaseProbe=resolve;});
 const probe=async({signature})=>{
  if(signature)return {available:true,hardware:profile};
  enterProbe();await gate;return {available:true,hardware:profile};
 };
 const first=refreshPaKaChiHardware({root,probe,readDynamicMetrics:async()=>({sampledAt:'shared-test',gpus:[]})});
 await entered;
 await assert.rejects(refreshHardwareInventory({root,readSignature:async()=>profile,probe:async()=>profile}),/Hardware-Probe läuft bereits/);
 releaseProbe();
 const written=await first;
 assert.equal(written.probeRefreshed,true);
 const reused=await refreshHardwareInventory({root,readSignature:async()=>profile,probe:async()=>{throw new Error('central inventory should have been reused');}});
 assert.equal(reused.probeRefreshed,false);
 assert.equal(reused.hardwareFingerprint,written.hardwareFingerprint);
 assert.equal((await readHardwareInventory({root})).hardwareFingerprint,written.hardwareFingerprint);
});
