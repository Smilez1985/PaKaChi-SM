import {createHash,randomUUID} from 'node:crypto';
import {mkdir,readFile,rename,rm,stat,utimes,writeFile} from 'node:fs/promises';
import {dirname,resolve} from 'node:path';

const INVENTORY_SCHEMA=1;
const DEFAULT_FILE='.pakachi/hardware/inventory.json';
const sleep=ms=>new Promise(resolveSleep=>setTimeout(resolveSleep,ms));
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const nullable=value=>value===undefined?null:value;
const gpuKey=gpu=>[gpu.vendor??'unknown',gpu.name??'unknown',gpu.deviceId??'unknown',gpu.vramBytes??'unknown'].join('|');

function normalizeProfile(profile){
 if(!profile||typeof profile!=='object'||Array.isArray(profile)||profile.schema!==1||!Array.isArray(profile.gpus))throw new Error('Ungültiges Hardware-Profil; erwartet wird Probe-Schema 1.');
 const gpus=profile.gpus.map(gpu=>({
  vendor:gpu.vendor??'unknown',name:gpu.name??'unknown',deviceId:nullable(gpu.deviceId),
  discrete:typeof gpu.discrete==='boolean'?gpu.discrete:null,unified:typeof gpu.unified==='boolean'?gpu.unified:null,
  vramBytes:Number.isFinite(gpu.vramBytes)&&gpu.vramBytes>=0?gpu.vramBytes:null,
  driverVersion:gpu.driverVersion??null,freeVramBytes:Number.isFinite(gpu.freeVramBytes)&&gpu.freeVramBytes>=0?gpu.freeVramBytes:null
 })).sort((a,b)=>gpuKey(a).localeCompare(gpuKey(b)));
 const hardware={
  os:profile.os??'unknown',arch:profile.arch??'unknown',cpu:profile.cpu??'unknown',
  cpuCores:Number.isInteger(profile.cpuCores)&&profile.cpuCores>0?profile.cpuCores:null,
  ramBytes:Number.isFinite(profile.ramBytes)&&profile.ramBytes>=0?profile.ramBytes:null,
  gpus:gpus.map(({driverVersion,freeVramBytes,...gpu})=>gpu)
 };
 const capabilities={
  supportsCuda:typeof profile.supportsCuda==='boolean'?profile.supportsCuda:null,
  supportsRocm:typeof profile.supportsRocm==='boolean'?profile.supportsRocm:null,
  supportsMetal:typeof profile.supportsMetal==='boolean'?profile.supportsMetal:null,
  cpuFlags:Array.isArray(profile.cpuFlags)?[...new Set(profile.cpuFlags.filter(x=>typeof x==='string'))].sort():[],
  gpuDrivers:gpus.map(gpu=>({key:gpuKey(gpu),version:gpu.driverVersion}))
 };
 const dynamic={sampledAt:new Date().toISOString(),gpus:gpus.map(gpu=>({key:gpuKey(gpu),freeVramBytes:gpu.freeVramBytes}))};
 return {hardware,capabilities,dynamic};
}

function validateInventory(value){
 if(!value||typeof value!=='object'||value.schema!==INVENTORY_SCHEMA||!value.hardware||!value.capabilities||!value.dynamic)throw new Error('Hardware-Inventar ist ungültig oder hat eine nicht unterstützte Version.');
 const expectedHardware=digest(value.hardware),expectedCapabilities=digest(value.capabilities);
 if(value.hardwareFingerprint!==expectedHardware||value.capabilityFingerprint!==expectedCapabilities)throw new Error('Hardware-Inventar-Fingerprint stimmt nicht.');
 return value;
}
async function readInventory(file){
 try{return validateInventory(JSON.parse(await readFile(file,'utf8')));}
 catch(error){if(error.code==='ENOENT')return null;return null;}
}
function processIsGone(pid){
 if(!Number.isSafeInteger(pid)||pid<=0)return false;
 try{process.kill(pid,0);return false;}catch(error){return error.code==='ESRCH';}
}
async function recoverDeadLock(lockPath,staleMs){
 const guard=lockPath+'.recovery';
 try{await mkdir(guard);}catch(error){if(error.code==='EEXIST')return false;throw error;}
 try{
  const owner=JSON.parse(await readFile(resolve(lockPath,'owner.json'),'utf8'));
  const info=await stat(lockPath);
  if(!processIsGone(owner.pid)||Date.now()-info.mtimeMs<=staleMs)return false;
  const check=JSON.parse(await readFile(resolve(lockPath,'owner.json'),'utf8'));
  if(check.token!==owner.token||!processIsGone(check.pid))return false;
  const quarantine=lockPath+'.dead.'+randomUUID();
  await rename(lockPath,quarantine);
  await rm(quarantine,{recursive:true,force:true});
  return true;
 }catch(error){if(error.code==='ENOENT'||error instanceof SyntaxError)return false;throw error;}
 finally{await rm(guard,{recursive:true,force:true});}
}
async function acquireLock(lockPath,{waitMs=10000,staleMs=120000}={}){
 await mkdir(dirname(lockPath),{recursive:true});
 const started=Date.now();
 while(true){
  try{
   await mkdir(lockPath);
   const owner={pid:process.pid,createdAt:Date.now(),token:randomUUID()};
   await writeFile(resolve(lockPath,'owner.json'),JSON.stringify(owner),{flag:'wx'});
   let stopped=false,busy=false;
   const heartbeat=setInterval(async()=>{if(stopped||busy)return;busy=true;try{const current=JSON.parse(await readFile(resolve(lockPath,'owner.json'),'utf8'));if(current.token!==owner.token){stopped=true;clearInterval(heartbeat);return;}const now=new Date();await utimes(lockPath,now,now);}catch{stopped=true;clearInterval(heartbeat);}finally{busy=false;}},Math.max(25,Math.floor(staleMs/3)));
   heartbeat.unref?.();
   return async()=>{stopped=true;clearInterval(heartbeat);try{const current=JSON.parse(await readFile(resolve(lockPath,'owner.json'),'utf8'));if(current.token===owner.token)await rm(lockPath,{recursive:true,force:true});}catch{}};
  }catch(error){
   if(error.code!=='EEXIST')throw error;
   if(await recoverDeadLock(lockPath,staleMs))continue;
   if(Date.now()-started>=waitMs)throw new Error('Zeitüberschreitung beim Warten auf die Hardware-Inventarsperre.');
   await sleep(50);
  }
 }
}
async function atomicWrite(file,value){
 const target=resolve(file),temporary=target+'.'+randomUUID()+'.tmp';
 await mkdir(dirname(target),{recursive:true});
 try{await writeFile(temporary,JSON.stringify(value,null,2)+'\n',{encoding:'utf8',flag:'wx',mode:0o600});await rename(temporary,target);}
 catch(error){await rm(temporary,{force:true}).catch(()=>{});throw error;}
}
function mergeDynamic(previous,next){
 const byKey=new Map((previous?.gpus??[]).map(gpu=>[gpu.key,gpu]));
 return {sampledAt:next?.sampledAt??null,gpus:(next?.gpus??[]).map(gpu=>({key:gpu.key,freeVramBytes:Number.isFinite(gpu.freeVramBytes)&&gpu.freeVramBytes>=0?gpu.freeVramBytes:(byKey.get(gpu.key)?.freeVramBytes??null)}))};
}

/**
 * Shared inventory API. readSignature must be a lightweight hardware/capability read;
 * probe is invoked only when the stable or capability fingerprint changed or no valid
 * inventory exists. Dynamic metrics are refreshed independently on every call.
 */
export async function refreshHardwareInventory({
 root=process.cwd(),file=resolve(root,DEFAULT_FILE),readSignature,probe,readDynamicMetrics,initialProfile,
 waitMs=10000,staleLockMs=120000
}={}){
 if(typeof readSignature!=='function'||typeof probe!=='function')throw new TypeError('readSignature und probe müssen Funktionen sein.');
 const target=resolve(file),release=await acquireLock(target+'.lock',{waitMs,staleMs:staleLockMs});
 try{
  const cached=await readInventory(target);
  const signature=normalizeProfile(await readSignature());
  const hardwareFingerprint=digest(signature.hardware),capabilityFingerprint=digest(signature.capabilities);
  const changed=!cached||cached.hardwareFingerprint!==hardwareFingerprint||cached.capabilityFingerprint!==capabilityFingerprint;
  let normalized=signature;
  if(changed){
   let seeded=false;
   if(!cached&&initialProfile){try{const candidate=normalizeProfile(typeof initialProfile==='function'?await initialProfile():initialProfile);if(digest(candidate.hardware)===hardwareFingerprint&&digest(candidate.capabilities)===capabilityFingerprint){normalized=candidate;seeded=true;}}catch{}}
   if(!seeded)normalized=normalizeProfile(await probe());
  }
  const finalHardwareFingerprint=digest(normalized.hardware),finalCapabilityFingerprint=digest(normalized.capabilities);
  let dynamicRead=normalized.dynamic;
  if(readDynamicMetrics){try{dynamicRead=await readDynamicMetrics();}catch{dynamicRead=cached?.dynamic??{sampledAt:null,gpus:normalized.dynamic.gpus.map(g=>({...g,freeVramBytes:null}))};}}
  const inventory={
   schema:INVENTORY_SCHEMA,hardwareFingerprint:finalHardwareFingerprint,capabilityFingerprint:finalCapabilityFingerprint,
   hardware:normalized.hardware,capabilities:normalized.capabilities,
   dynamic:mergeDynamic(cached?.dynamic,dynamicRead),
   updatedAt:new Date().toISOString(),probeRefreshed:changed
  };
  await atomicWrite(target,inventory);
  return inventory;
 } finally {await release();}
}

export async function readHardwareInventory({root=process.cwd(),file=resolve(root,DEFAULT_FILE)}={}){
 const inventory=await readInventory(resolve(file));
 if(!inventory)throw new Error('Kein gültiges Hardware-Inventar vorhanden.');
 return inventory;
}
