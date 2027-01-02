import {createHash,randomUUID} from 'node:crypto';
import {mkdir,readFile,rm,writeFile} from 'node:fs/promises';
import {dirname,resolve} from 'node:path';
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {fileURLToPath} from 'node:url';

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
 let raw;
 try{raw=await readFile(file,'utf8');}
 catch(error){if(error.code==='ENOENT')return null;throw error;}
 let parsed;
 try{parsed=JSON.parse(raw);}
 catch{return null;}
 try{return validateInventory(parsed);}
 catch{return null;}
}
async function acquireLock(lockPath){
 await mkdir(dirname(lockPath),{recursive:true});
 const helper=resolve(dirname(fileURLToPath(import.meta.url)),'inventory-lock.py');
 const command=process.platform==='win32'?'py':'python3';
 const args=process.platform==='win32'?['-3','-I',helper,lockPath]:['-I',helper,lockPath];
 const child=spawn(command,args,{stdio:['pipe','pipe','pipe'],windowsHide:true});
 let stderr='',closedResult=null;
 child.stderr.setEncoding('utf8');
 child.stderr.on('data',chunk=>{stderr+=chunk;});
 const exited=new Promise(resolveExit=>child.once('close',(code,signal)=>{closedResult={code,signal};resolveExit(closedResult);}));
 const lines=[],waiters=[];
 const output=createInterface({input:child.stdout});
 output.on('line',line=>{const waiter=waiters.shift();if(waiter)waiter.resolve(line);else lines.push(line);});
 const nextLine=()=>{
  if(lines.length)return Promise.resolve(lines.shift());
  if(closedResult)return Promise.reject(new Error('Hardware-Sperrprozess wurde beendet ('+(closedResult.signal??closedResult.code)+'): '+stderr.trim()));
  return new Promise((resolveLine,rejectLine)=>waiters.push({resolve:resolveLine,reject:rejectLine}));
 };
 exited.then(({code,signal})=>{const error=new Error('Hardware-Sperrprozess wurde beendet ('+(signal??code)+'): '+stderr.trim());while(waiters.length)waiters.shift().reject(error);});
 child.once('error',error=>{while(waiters.length)waiters.shift().reject(error);});
 let status;
 try{status=(await nextLine()).trim();}
 catch(error){child.stdin.destroy();await exited;throw error;}
 if(status==='BUSY'){child.stdin.destroy();await exited;throw new Error('Hardware-Probe läuft bereits; paralleler Start wurde abgebrochen.');}
 if(status!=='LOCKED'){child.stdin.destroy();await exited;throw new Error('Hardware-Sperre konnte nicht übernommen werden: '+(status||stderr.trim()||'unbekannte Antwort'));}
 const assertHeld=()=>{if(closedResult)throw new Error('Hardware-Sperre ging während der Probe verloren ('+(closedResult.signal??closedResult.code)+'): '+stderr.trim());};
 let released=false;
 return {
  assertHeld,
  commit:async(temporary,target)=>{
   assertHeld();
   const command=JSON.stringify({op:'commit',temporary:resolve(temporary),target:resolve(target)});
   await new Promise((resolveWrite,rejectWrite)=>child.stdin.write(command+'\n',error=>error?rejectWrite(error):resolveWrite()));
   const response=(await nextLine()).trim();
   if(response!=='COMMITTED')throw new Error('Atomarer Inventar-Commit durch Lock-Helfer fehlgeschlagen: '+response);
  },
  release:async()=>{
   if(released)return;
   released=true;child.stdin.end();
   const result=await exited;output.close();
   if(result.code!==0)throw new Error('Hardware-Sperrprozess wurde unerwartet beendet ('+(result.signal??result.code)+'): '+stderr.trim());
  }
 };
}
async function atomicWrite(file,value,commit){
 const target=resolve(file),temporary=target+'.'+randomUUID()+'.tmp';
 await mkdir(dirname(target),{recursive:true});
 try{await writeFile(temporary,JSON.stringify(value,null,2)+'\n',{encoding:'utf8',flag:'wx',mode:0o600});await commit(temporary,target);}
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
 root=process.cwd(),file=resolve(root,DEFAULT_FILE),readSignature,probe,readDynamicMetrics,initialProfile,acquireLockImpl=acquireLock,
}={}){
 if(typeof readSignature!=='function'||typeof probe!=='function')throw new TypeError('readSignature und probe müssen Funktionen sein.');
 if(typeof acquireLockImpl!=='function')throw new TypeError('acquireLockImpl muss eine Funktion sein.');
 const target=resolve(file),lockFile=resolve(dirname(target),'..','locks','hardware-inventory.lock'),lock=await acquireLockImpl(lockFile);
 try{
  const cached=await readInventory(target);
  const signature=normalizeProfile(await readSignature());
  const hardwareFingerprint=digest(signature.hardware),capabilityFingerprint=digest(signature.capabilities);
  const changed=!cached||cached.hardwareFingerprint!==hardwareFingerprint||cached.capabilityFingerprint!==capabilityFingerprint;
  let normalized=signature;
  if(changed){
   let seeded=false;
   if(!cached&&initialProfile){try{const candidate=normalizeProfile(typeof initialProfile==='function'?await initialProfile():initialProfile);if(digest(candidate.hardware)===hardwareFingerprint&&digest(candidate.capabilities)===capabilityFingerprint){normalized=candidate;seeded=true;}}catch{}}
   if(!seeded){
    normalized=normalizeProfile(await probe());
    if(digest(normalized.hardware)!==hardwareFingerprint||digest(normalized.capabilities)!==capabilityFingerprint){
     throw new Error('Hardware-Signatur änderte sich während der vollständigen Probe; Inventar wurde nicht geschrieben.');
    }
   }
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
  lock.assertHeld();
  await atomicWrite(target,inventory,lock.commit);
  return inventory;
 } finally {await lock.release();}
}

export async function readHardwareInventory({root=process.cwd(),file=resolve(root,DEFAULT_FILE)}={}){
 const inventory=await readInventory(resolve(file));
 if(!inventory)throw new Error('Kein gültiges Hardware-Inventar vorhanden.');
 return inventory;
}
