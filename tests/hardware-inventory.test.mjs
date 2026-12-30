import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm,writeFile,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {refreshHardwareInventory,readHardwareInventory} from '../scripts/hardware/inventory.mjs';

const GiB=1024**3;
const profile=(patch={})=>({schema:1,os:'linux',arch:'x86_64',cpu:'CPU A',cpuCores:8,ramBytes:32*GiB,gpus:[{vendor:'nvidia',name:'GPU A',deviceId:'gpu-0',discrete:true,unified:false,vramBytes:8*GiB,freeVramBytes:7*GiB,driverVersion:'580.1'}],supportsCuda:true,supportsRocm:null,supportsMetal:false,cpuFlags:['avx2','avx'],...patch});
async function fixture(t){const root=await mkdtemp(join(tmpdir(),'pakachi-inventory-'));t.after(()=>rm(root,{recursive:true,force:true}));return {root,file:join(root,'.pakachi','hardware','inventory.json')};}

test('creates inventory with separate stable and capability fingerprints',async t=>{
 const {root,file}=await fixture(t);let probes=0;
 const inv=await refreshHardwareInventory({root,file,readSignature:async()=>profile(),probe:async()=>{probes++;return profile();}});
 assert.equal(probes,1);assert.equal(inv.schema,1);assert.equal(inv.hardware.ramBytes,32*GiB);
 assert.equal(inv.hardware.gpus[0].vramBytes,8*GiB);assert.equal(inv.dynamic.gpus[0].freeVramBytes,7*GiB);
 assert.match(inv.hardwareFingerprint,/^[a-f0-9]{64}$/);assert.match(inv.capabilityFingerprint,/^[a-f0-9]{64}$/);
});

test('volatile free VRAM changes do not trigger a full probe and are refreshed',async t=>{
 const {root,file}=await fixture(t);let probes=0,free=7*GiB;
 const options={root,file,readSignature:async()=>profile({gpus:[{...profile().gpus[0],freeVramBytes:free}]}),probe:async()=>{probes++;return profile({gpus:[{...profile().gpus[0],freeVramBytes:free}]});},readDynamicMetrics:async()=>({sampledAt:'now',gpus:[{key:'nvidia|GPU A|gpu-0|8589934592',freeVramBytes:free}]})};
 await refreshHardwareInventory(options);free=3*GiB;
 const second=await refreshHardwareInventory(options);
 assert.equal(probes,1);assert.equal(second.probeRefreshed,false);assert.equal(second.dynamic.gpus[0].freeVramBytes,3*GiB);
});

test('driver or capability changes trigger a full probe but keep identity fingerprint',async t=>{
 const {root,file}=await fixture(t);let driver='580.1',probes=0;
 const options={root,file,readSignature:async()=>profile({gpus:[{...profile().gpus[0],driverVersion:driver}]}),probe:async()=>{probes++;return profile({gpus:[{...profile().gpus[0],driverVersion:driver}]});}};
 const first=await refreshHardwareInventory(options);driver='581.0';
 const second=await refreshHardwareInventory(options);
 assert.equal(probes,2);assert.equal(first.hardwareFingerprint,second.hardwareFingerprint);assert.notEqual(first.capabilityFingerprint,second.capabilityFingerprint);
});

test('hardware identity changes trigger a full probe',async t=>{
 const {root,file}=await fixture(t);let cpu='CPU A',probes=0;
 const options={root,file,readSignature:async()=>profile({cpu}),probe:async()=>{probes++;return profile({cpu});}};
 const first=await refreshHardwareInventory(options);cpu='CPU B';const second=await refreshHardwareInventory(options);
 assert.equal(probes,2);assert.notEqual(first.hardwareFingerprint,second.hardwareFingerprint);
});

test('probe failure preserves the previous valid inventory',async t=>{
 const {root,file}=await fixture(t);
 const base={root,file,readSignature:async()=>profile(),probe:async()=>profile()};
 const first=await refreshHardwareInventory(base);const before=await readFile(file,'utf8');
 await assert.rejects(refreshHardwareInventory({...base,readSignature:async()=>profile({cpu:'changed'}),probe:async()=>{throw new Error('probe failed');}}),/probe failed/);
 assert.equal(await readFile(file,'utf8'),before);assert.equal((await readHardwareInventory({file})).hardwareFingerprint,first.hardwareFingerprint);
});

test('unknown measurements remain null rather than zero',async t=>{
 const {root,file}=await fixture(t);const unknown=profile({ramBytes:null,gpus:[]});
 const inv=await refreshHardwareInventory({root,file,readSignature:async()=>unknown,probe:async()=>unknown});
 assert.equal(inv.hardware.ramBytes,null);assert.equal(inv.hardware.gpus.length,0);
});

test('corrupt inventory is replaced only after a successful probe',async t=>{
 const {root,file}=await fixture(t);await mkdir(join(root,'.pakachi','hardware'),{recursive:true});await writeFile(file,'not-json');
 const inv=await refreshHardwareInventory({root,file,readSignature:async()=>profile(),probe:async()=>profile()});
 assert.equal(inv.schema,1);assert.equal((await readHardwareInventory({file})).hardwareFingerprint,inv.hardwareFingerprint);
});

test('concurrent startup callers serialize and run only one full probe',async t=>{
 const {root,file}=await fixture(t);let probes=0;
 const options={root,file,readSignature:async()=>profile(),probe:async()=>{probes++;await new Promise(resolve=>setTimeout(resolve,80));return profile();}};
 const [a,b]=await Promise.all([refreshHardwareInventory(options),refreshHardwareInventory(options)]);
 assert.equal(probes,1);assert.equal(a.hardwareFingerprint,b.hardwareFingerprint);
 assert.equal((await readHardwareInventory({file})).hardwareFingerprint,a.hardwareFingerprint);
});

test('dynamic metric failure preserves prior measurements and inventory',async t=>{
 const {root,file}=await fixture(t);
 const base={root,file,readSignature:async()=>profile(),probe:async()=>profile(),readDynamicMetrics:async()=>({sampledAt:'initial',gpus:[{key:'nvidia|GPU A|gpu-0|8589934592',freeVramBytes:6*GiB}]})};
 const first=await refreshHardwareInventory(base);
 const second=await refreshHardwareInventory({...base,readDynamicMetrics:async()=>{throw new Error('transient nvidia-smi failure');}});
 assert.equal(second.probeRefreshed,false);assert.equal(second.dynamic.gpus[0].freeVramBytes,6*GiB);
 assert.equal(first.hardwareFingerprint,second.hardwareFingerprint);
});

test('validated bootstrap profile avoids redundant full probe',async t=>{
 const {root,file}=await fixture(t);const seed=profile();let probes=0;
 const inv=await refreshHardwareInventory({root,file,readSignature:async()=>profile(),initialProfile:seed,probe:async()=>{probes++;throw new Error('must not run');}});
 assert.equal(probes,0);assert.equal(inv.hardwareFingerprint,(await readHardwareInventory({file})).hardwareFingerprint);
});
test('bootstrap profile with a mismatched fingerprint is ignored',async t=>{
 const {root,file}=await fixture(t);let probes=0;
 const inv=await refreshHardwareInventory({root,file,readSignature:async()=>profile(),initialProfile:profile({cpu:'wrong'}),probe:async()=>{probes++;return profile();}});
 assert.equal(probes,1);assert.equal(inv.hardware.cpu,'CPU A');
});
