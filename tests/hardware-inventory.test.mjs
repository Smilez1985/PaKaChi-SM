import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm,writeFile,mkdir,readdir} from 'node:fs/promises';
import {join,dirname} from 'node:path';
import {tmpdir} from 'node:os';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createInterface} from 'node:readline';
import {pathToFileURL,fileURLToPath} from 'node:url';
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

test('full probe must match the preceding signature before inventory is committed',async t=>{
 const {root,file}=await fixture(t);const original=profile();
 const first=await refreshHardwareInventory({root,file,readSignature:async()=>original,probe:async()=>original});
 const before=await readFile(file,'utf8');
 await assert.rejects(refreshHardwareInventory({
  root,file,
  readSignature:async()=>profile({cpu:'signature changed before full probe'}),
  probe:async()=>profile({cpu:'different hardware observed by full probe'})
 }),/Hardware-Signatur änderte sich während der vollständigen Probe/);
 assert.equal(await readFile(file,'utf8'),before,'mismatched probe must not overwrite the last valid inventory');
 assert.equal((await readHardwareInventory({file})).hardwareFingerprint,first.hardwareFingerprint);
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

test('inventory filesystem read errors abort without starting a probe',async t=>{
 const {root,file}=await fixture(t);await mkdir(file,{recursive:true});let probes=0,signatures=0;
 await assert.rejects(refreshHardwareInventory({
  root,file,
  readSignature:async()=>{signatures++;return profile();},
  probe:async()=>{probes++;return profile();}
 }),{code:'EISDIR'});
 assert.equal(signatures,0,'signature read must not run after an inventory filesystem error');
 assert.equal(probes,0,'a filesystem error must not be treated as a missing inventory');
 assert.equal((await (await import('node:fs/promises')).stat(file)).isDirectory(),true);
});

test('concurrent probe is rejected while first measurement owns the lock',async t=>{
 const {root,file}=await fixture(t);let probes=0,active=0,maxActive=0,started;
 const entered=new Promise(resolve=>{started=resolve;});
 const options={root,file,readSignature:async()=>profile(),probe:async()=>{probes++;active++;maxActive=Math.max(maxActive,active);started();try{await new Promise(resolve=>setTimeout(resolve,250));return profile();}finally{active--;}}};
 const first=refreshHardwareInventory(options);await entered;
 const before=Date.now();
 await assert.rejects(refreshHardwareInventory(options),/Hardware-Probe läuft bereits/);
 assert.ok(Date.now()-before<200,'parallel caller must not wait for measurement');
 assert.equal(active,1);assert.equal(probes,1);assert.equal(maxActive,1);
 await assert.rejects(import('node:fs/promises').then(fs=>fs.readdir(dirname(file))),{code:'ENOENT'},'hardware inventory directory must remain untouched while the probe is running');
 const result=await first;assert.equal((await readHardwareInventory({file})).hardwareFingerprint,result.hardwareFingerprint);
});

test('real killed probe leaves prior inventory unchanged and next attempt recovers',async t=>{
 const {root,file}=await fixture(t);
 await refreshHardwareInventory({root,file,readSignature:async()=>profile(),probe:async()=>profile()});
 const before=await readFile(file,'utf8');
 const moduleUrl=new URL('../scripts/hardware/inventory.mjs',import.meta.url).href;
 const changed=profile({cpu:'changed'});
 const script=`import {refreshHardwareInventory} from ${JSON.stringify(moduleUrl)};
 const profile=${JSON.stringify(changed)};
 await refreshHardwareInventory({root:process.argv[1],file:process.argv[2],readSignature:async()=>profile,probe:async()=>{process.stdout.write('PROBE_STARTED\\n');await new Promise(()=>{});}});`;
 const child=spawn(process.execPath,['--input-type=module','-e',script,root,file],{stdio:['ignore','pipe','pipe']});
 t.after(()=>{if(child.exitCode===null&&child.signalCode===null)child.kill('SIGKILL');});
 let stderr='';child.stderr.on('data',chunk=>{stderr+=chunk;});
 await Promise.race([new Promise((resolve,reject)=>{let output='';child.stdout.on('data',chunk=>{output+=chunk;if(output.includes('PROBE_STARTED'))resolve();});child.once('exit',()=>reject(new Error('child exited before probe: '+stderr)));}),new Promise((_,reject)=>setTimeout(()=>reject(new Error('child did not enter probe: '+stderr)),5000))]);
 assert.equal(await readFile(file,'utf8'),before);
 const exited=once(child,'exit');child.kill('SIGKILL');await exited;
 assert.equal(await readFile(file,'utf8'),before);
 let probes=0;const recovered=await refreshHardwareInventory({root,file,readSignature:async()=>changed,probe:async()=>{probes++;return changed;}});
 assert.equal(probes,1);assert.equal(recovered.hardware.cpu,'changed');
 assert.equal((await readHardwareInventory({file})).hardwareFingerprint,recovered.hardwareFingerprint);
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

test('lost OS lock during a probe prevents inventory commit',async t=>{
 const {root,file}=await fixture(t);
 const base={root,file,readSignature:async()=>profile(),probe:async()=>profile()};
 const first=await refreshHardwareInventory(base);
 const before=await readFile(file,'utf8');
 let released=false;
 await assert.rejects(refreshHardwareInventory({
  ...base,
  readSignature:async()=>profile({cpu:'changed'}),
  probe:async()=>profile({cpu:'changed'}),
  acquireLockImpl:async()=>({
   assertHeld(){throw new Error('Hardware-Sperre ging während der Probe verloren (SIGKILL)');},
   async release(){released=true;}
  })
 }),/Hardware-Sperre ging während der Probe verloren/);
 assert.equal(released,true,'lock cleanup must still run after lock loss');
 assert.equal(await readFile(file,'utf8'),before,'a probe without its OS lock must never commit');
 assert.equal((await readHardwareInventory({file})).hardwareFingerprint,first.hardwareFingerprint);
});

test('lock helper rejects a staged inventory commit after ownership loss and cleanup preserves old data',async t=>{
 const {root,file}=await fixture(t);
 const first=await refreshHardwareInventory({root,file,readSignature:async()=>profile(),probe:async()=>profile()});
 const before=await readFile(file,'utf8');
 let checks=0,commits=0,released=false;
 await assert.rejects(refreshHardwareInventory({
  root,file,readSignature:async()=>profile({cpu:'changed'}),probe:async()=>profile({cpu:'changed'}),
  acquireLockImpl:async()=>({
   assertHeld(){checks++;},
   async commit(){commits++;throw new Error('lock helper exited before commit');},
   async release(){released=true;}
  })
 }),/lock helper exited before commit/);
 assert.equal(checks,1,'lock must be checked before staging');
 assert.equal(commits,1,'replacement must be delegated to the lock owner');
 assert.equal(released,true,'lock cleanup must still run after failed commit');
 assert.equal(await readFile(file,'utf8'),before,'failed lock-owned commit must preserve the previous inventory');
 assert.deepEqual(await readdir(dirname(file)),['inventory.json'],'staged temporary file must be removed after commit failure');
 assert.equal((await readHardwareInventory({file})).hardwareFingerprint,first.hardwareFingerprint);
});

test('OS lock helper performs atomic replacement while retaining exclusive ownership',async t=>{
 const {root,file}=await fixture(t);
 const lockPath=join(root,'.pakachi','locks','inventory.lock');
 const helper=new URL('../scripts/hardware/inventory-lock.py',import.meta.url);
 const command=process.platform==='win32'?'py':'python3';
 const args=process.platform==='win32'?['-3','-I',fileURLToPath(helper),lockPath]:['-I',fileURLToPath(helper),lockPath];
 const start=()=>{
  const child=spawn(command,args,{stdio:['pipe','pipe','pipe'],windowsHide:true});
  const lines=createInterface({input:child.stdout});
  const exited=once(child,'exit');
  return {child,lines,exited,next:()=>new Promise(resolve=>lines.once('line',resolve))};
 };
 const owner=start();t.after(()=>{if(owner.child.exitCode===null&&owner.child.signalCode===null)owner.child.kill('SIGKILL');});
 assert.equal(await owner.next(),'LOCKED');
 const temporary=file+'.staged';
 await mkdir(dirname(file),{recursive:true});
 await writeFile(file,'old inventory');
 await writeFile(temporary,'new inventory');
 owner.child.stdin.write(JSON.stringify({op:'commit',temporary,target:file})+'\n');
 assert.equal(await owner.next(),'COMMITTED');
 assert.equal(await readFile(file,'utf8'),'new inventory');
 const contender=start();t.after(()=>{if(contender.child.exitCode===null&&contender.child.signalCode===null)contender.child.kill('SIGKILL');});
 assert.equal(await contender.next(),'BUSY','lock must remain held after the atomic replacement');
 const [busyCode]=await contender.exited;
 assert.equal(busyCode,73);
 owner.child.stdin.end();
 const [ownerCode]=await owner.exited;
 assert.equal(ownerCode,0);
 const recovered=start();t.after(()=>{if(recovered.child.exitCode===null&&recovered.child.signalCode===null)recovered.child.kill('SIGKILL');});
 assert.equal(await recovered.next(),'LOCKED','a subsequent owner must acquire the lock after release');
 recovered.child.stdin.end();
 const [recoveredCode]=await recovered.exited;
 assert.equal(recoveredCode,0);
});
