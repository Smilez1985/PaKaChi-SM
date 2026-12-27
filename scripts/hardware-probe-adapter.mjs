import {stat} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {homedir} from 'node:os';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';

const exec=promisify(execFile);
const GiB=1024**3;

/** Resolve only explicit or conventional sibling locations; never walk or scan whole disks. */
export async function findFrameworkHardwareProbe({root=process.cwd(),env=process.env,home=homedir()}={}) {
 const candidates=[
  env.PAKACHI_HARDWARE_PROBE,
  join(resolve(root),'scripts','vendor','LLM_Cross-Compiler_Framework','hardware_probe.py'),
  join(resolve(root),'..','LLM_Cross-Compiler_Framework','scripts','hardware_probe.py'),
  join(resolve(root),'tools','LLM_Cross-Compiler_Framework','scripts','hardware_probe.py'),
  join(home,'LLM_Cross-Compiler_Framework','scripts','hardware_probe.py'),
 ].filter(Boolean).map(path=>resolve(path));
 for(const path of [...new Set(candidates)]) {
  try {const info=await stat(path);if(info.isFile())return path;} catch {}
 }
 return null;
}

/** Parse schema-2 JSON emitted by the existing LLM Cross-Compiler Framework probe. */
export function parseFrameworkHardwareProfile(profile) {
 if(!profile||typeof profile!=='object'||Array.isArray(profile)||String(profile.PROBE_SCHEMA)!=='2') {
  throw new Error('Unbekanntes Hardware-Probe-Schema; erwartet wird Schema 2.');
 }
 const number=(key)=>{const value=profile[key];if(value===undefined||value===null||value==='')return null;const n=Number(value);return Number.isFinite(n)&&n>=0?n:null;};
 const bool=(key)=>profile[key]==='ON'?true:profile[key]==='OFF'?false:null;
 const ramMb=number('RAM_TOTAL_MB');
 const count=number('GPU_COUNT')??0;
 if(!Number.isInteger(count)||count>16)throw new Error('Ungültige GPU_COUNT-Angabe.');
 const gpus=[];
 for(let i=0;i<count;i++) {
  const prefix=`GPU${i}_`;
  const vramMb=number(prefix+'VRAM_MB');
  gpus.push({
   index:i,vendor:profile[prefix+'VENDOR']??'unknown',name:profile[prefix+'NAME']??'unknown',
   discrete:bool(prefix+'DISCRETE'),unified:bool(prefix+'UNIFIED'),
   vramBytes:vramMb===null?null:vramMb*1024**2,
   freeVramBytes:(number(prefix+'VRAM_FREE_MB')??null)===null?null:number(prefix+'VRAM_FREE_MB')*1024**2,
   driverVersion:profile[prefix+'DRIVER_VERSION']??null,
  });
 }
 return {
  schema:2,os:profile.OS??'unknown',arch:profile.ARCH??'unknown',
  cpu:profile.CPU_MODEL??'unknown',cpuCores:number('CPU_CORES_LOGICAL'),
  ramBytes:ramMb===null?null:ramMb*1024**2,
  gpus,supportsCuda:bool('SUPPORTS_CUDA'),supportsRocm:profile.ROCM_VERSION!==undefined||Boolean(profile.ROCM_GFX_TARGETS),supportsMetal:bool('METAL'),
  cpuFlags:String(profile.CPU_FLAGS_ALL??'').split(',').filter(Boolean),
  warnings:String(profile.PROBE_WARNINGS??'').split(',').filter(Boolean),
 };
}

/** TripoSR's commonly cited ~6 GiB is a dedicated-GPU VRAM guideline, not system RAM. */
export function assessTripoSRHardware(hardware) {
 const minimumVram=6*GiB;
 const cudaGpu=hardware.gpus.find(gpu=>gpu.vendor==='nvidia'&&gpu.discrete===true&&gpu.vramBytes!==null&&gpu.vramBytes>=minimumVram&&gpu.freeVramBytes!==null&&gpu.freeVramBytes>=minimumVram);
 const cudaReady=hardware.supportsCuda===true&&Boolean(cudaGpu);
 return {
  recommendedDevice:cudaReady?'cuda:0':'cpu',
  cudaReady,
  gpuRequirementBytes:minimumVram,
  systemRamBytes:hardware.ramBytes,
  gpu:cudaGpu??null,
  cpuFallbackAvailable:true,
  notes:cudaReady?[]:[
   'Keine bestätigte NVIDIA-CUDA-GPU mit mindestens 6 GiB dediziertem VRAM gefunden.',
   'CPU-Inferenz bleibt möglich, kann aber deutlich langsamer sein.',
   'System-RAM und GPU-VRAM werden getrennt bewertet; fehlende Messwerte gelten nicht als ausreichend.',
  ],
 };
}

/** Run the framework's no-network, no-install hardware probe; never substitute guesses for missing measurements. */
export async function probePaKaChiHardware({root=process.cwd(),env=process.env,python=process.platform==='win32'?'py':'python3',launch=exec}={}) {
 const script=await findFrameworkHardwareProbe({root,env});
 if(!script)return {available:false,source:null,reason:'LLM_Cross-Compiler_Framework hardware_probe.py nicht gefunden.'};
 let stdout;
 try {
  const result=await launch(python,process.platform==='win32'?['-3','-I',script,'--json','--no-toolchain','--no-pair']:['-I',script,'--json','--no-toolchain','--no-pair'],{timeout:30000,maxBuffer:1024*1024,windowsHide:true});
  stdout=result.stdout;
 } catch(error) {
  return {available:false,source:script,reason:`Hardware-Probe konnte nicht ausgeführt werden: ${error.message}`};
 }
 try {
  const raw=JSON.parse(String(stdout).trim());
  const hardware=parseFrameworkHardwareProfile(raw);
  return {available:true,source:script,hardware,triposr:assessTripoSRHardware(hardware)};
 } catch(error) {
  return {available:false,source:script,reason:`Hardware-Probe lieferte kein gültiges Schema-2-JSON: ${error.message}`};
 }
}

/** CLI used by both idempotent installers; probe failures are reported as data, not hidden. */
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
 probePaKaChiHardware().then(result=>{console.log(JSON.stringify(result,null,2));}).catch(error=>{console.log(JSON.stringify({available:false,reason:error.message}));});
}
