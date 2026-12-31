import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdir,mkdtemp,rm,utimes,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {refreshPaKaChiHardware,stableProfile} from '../scripts/hardware/refresh-inventory.mjs';
const profile={schema:1,os:'linux',arch:'x64',cpu:'CPU',cpuCores:4,ramBytes:100,gpus:[],supportsCuda:null,supportsRocm:null,supportsMetal:false,cpuFlags:[],warnings:[]};
test('unchanged startup uses signature without full probe',async t=>{const root=await mkdtemp(join(tmpdir(),'pk-sign-'));t.after(()=>rm(root,{recursive:true,force:true}));const calls=[];const probe=async({signature})=>{calls.push(signature);return {available:true,hardware:profile};};const readDynamicMetrics=async()=>({sampledAt:new Date().toISOString(),gpus:[]});await refreshPaKaChiHardware({root,probe,readDynamicMetrics});await refreshPaKaChiHardware({root,probe,readDynamicMetrics});assert.deepEqual(calls,[true,false,true]);});
test('volatile GPU memory is excluded from signature comparison',()=>{const p={...profile,gpus:[{name:'GPU',freeVramBytes:1}]};assert.deepEqual(stableProfile(p),stableProfile({...p,gpus:[{name:'GPU',freeVramBytes:2}]}));});

test('unchanged hardware refreshes volatile metrics independently',async t=>{const root=await mkdtemp(join(tmpdir(),'pk-dyn-'));t.after(()=>rm(root,{recursive:true,force:true}));let free=10,full=0;const gpu={vendor:'nvidia',name:'GPU',deviceId:'GPU-1',discrete:true,unified:false,vramBytes:100,freeVramBytes:99,driverVersion:'1'};const probe=async({signature})=>{if(!signature)full++;return {available:true,hardware:{...profile,gpus:[gpu]}};};const readDynamicMetrics=async()=>({sampledAt:new Date().toISOString(),gpus:[{key:'nvidia|GPU|GPU-1|100',freeVramBytes:free}]});await refreshPaKaChiHardware({root,probe,readDynamicMetrics});free=3;const result=await refreshPaKaChiHardware({root,probe,readDynamicMetrics});assert.equal(full,1);assert.equal(result.dynamic.gpus[0].freeVramBytes,3);});

test('lock heartbeat prevents a long probe from being treated as stale',async t=>{
 const root=await mkdtemp(join(tmpdir(),'pk-lock-heartbeat-'));
 t.after(()=>rm(root,{recursive:true,force:true}));
 const {refreshHardwareInventory}=await import('../scripts/hardware/inventory.mjs');
 let full=0,active=0,maxActive=0;
 let started;
 const probeStarted=new Promise(resolve=>{started=resolve;});
 const options={root,waitMs:2000,staleLockMs:120,readSignature:async()=>profile,probe:async()=>{
  full++;active++;maxActive=Math.max(maxActive,active);started();
  try{await new Promise(r=>setTimeout(r,450));return profile;}finally{active--;}
 }};
 const first=refreshHardwareInventory(options);
 await probeStarted;
 const second=refreshHardwareInventory(options);
 const results=await Promise.all([first,second]);
 assert.equal(full,1);
 assert.equal(maxActive,1);
 assert.deepEqual(results[0].hardware,results[1].hardware);
 assert.equal(results.filter(x=>x.probeRefreshed).length,1);
});

test('stale timestamp cannot evict a live owner',async t=>{
 const root=await mkdtemp(join(tmpdir(),'pk-live-lock-'));t.after(()=>rm(root,{recursive:true,force:true}));
 const lock=join(root,'.pakachi','hardware','inventory.json.lock');await mkdir(lock,{recursive:true});
 await writeFile(join(lock,'owner.json'),JSON.stringify({pid:process.pid,token:'live'}));
 const old=new Date(Date.now()-10000);await utimes(lock,old,old);
 const {refreshHardwareInventory}=await import('../scripts/hardware/inventory.mjs');
 await assert.rejects(refreshHardwareInventory({root,waitMs:160,staleLockMs:40,readSignature:async()=>profile,probe:async()=>profile}),/Zeitüberschreitung/);
});
test('stale lock of dead process is recovered',async t=>{
 const root=await mkdtemp(join(tmpdir(),'pk-dead-lock-'));t.after(()=>rm(root,{recursive:true,force:true}));
 const lock=join(root,'.pakachi','hardware','inventory.json.lock');await mkdir(lock,{recursive:true});
 await writeFile(join(lock,'owner.json'),JSON.stringify({pid:2147483647,token:'dead'}));
 const old=new Date(Date.now()-10000);await utimes(lock,old,old);
 const {refreshHardwareInventory}=await import('../scripts/hardware/inventory.mjs');
 const result=await refreshHardwareInventory({root,waitMs:1000,staleLockMs:40,readSignature:async()=>profile,probe:async()=>profile});
 assert.equal(result.probeRefreshed,true);
});
