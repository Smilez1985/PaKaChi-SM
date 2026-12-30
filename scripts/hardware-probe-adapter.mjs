import {stat} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
const exec=promisify(execFile),GiB=1024**3;
export async function findPaKaChiHardwareProbe({root=process.cwd()}={}){const p=join(resolve(root),'scripts','hardware','probe.py');try{return (await stat(p)).isFile()?p:null;}catch{return null;}}
export function parsePaKaChiHardwareProfile(p){
 if(!p||typeof p!=='object'||Array.isArray(p)||p.schema!==1)throw new Error('Unbekanntes PaKaChi-Hardware-Probe-Schema; erwartet wird Schema 1.');
 const n=v=>v==null||v===''?null:Number.isFinite(Number(v))&&Number(v)>=0?Number(v):null;
 if(!Array.isArray(p.gpus))throw new Error('Ungültige GPU-Liste.');
 return {schema:1,os:p.os??'unknown',arch:p.arch??'unknown',cpu:p.cpu??'unknown',cpuCores:n(p.cpuCores),ramBytes:n(p.ramBytes),gpus:p.gpus.map((g,index)=>({index,deviceId:typeof g.deviceId==='string'&&g.deviceId?g.deviceId:null,vendor:g.vendor??'unknown',name:g.name??'unknown',discrete:typeof g.discrete==='boolean'?g.discrete:null,unified:typeof g.unified==='boolean'?g.unified:null,vramBytes:n(g.vramBytes),freeVramBytes:n(g.freeVramBytes),driverVersion:g.driverVersion??null})),supportsCuda:typeof p.supportsCuda==='boolean'?p.supportsCuda:null,supportsRocm:typeof p.supportsRocm==='boolean'?p.supportsRocm:null,supportsMetal:typeof p.supportsMetal==='boolean'?p.supportsMetal:null,cpuFlags:Array.isArray(p.cpuFlags)?p.cpuFlags.filter(x=>typeof x==='string'):[],warnings:Array.isArray(p.warnings)?p.warnings.filter(x=>typeof x==='string'):[]};
}
export function assessTripoSRHardware(h){const min=6*GiB,g=h.gpus.find(x=>x.vendor==='nvidia'&&x.discrete===true&&x.vramBytes!==null&&x.vramBytes>=min&&x.freeVramBytes!==null&&x.freeVramBytes>=min),ready=h.supportsCuda===true&&Boolean(g);return {recommendedDevice:ready?'cuda:0':'cpu',cudaReady:ready,gpuRequirementBytes:min,systemRamBytes:h.ramBytes,gpu:g??null,cpuFallbackAvailable:true,notes:ready?[]:['Keine bestätigte NVIDIA-CUDA-GPU mit mindestens 6 GiB dediziertem VRAM gefunden.','CPU-Inferenz bleibt möglich; fehlende Messwerte gelten nicht als ausreichend.']};}
export async function probePaKaChiHardware({root=process.cwd(),python=process.platform==='win32'?'py':'python3',launch=exec,signature=false}={}){const script=await findPaKaChiHardwareProbe({root});if(!script)return {available:false,source:null,reason:'PaKaChi-Hardware-Probe nicht gefunden.'};try{const args=[...(process.platform==='win32'?['-3','-I',script]:['-I',script]),...(signature?['--signature']:[])],r=await launch(python,args,{timeout:15000,maxBuffer:1048576,windowsHide:true}),hardware=parsePaKaChiHardwareProfile(JSON.parse(String(r.stdout).trim()));return {available:true,source:script,hardware,triposr:assessTripoSRHardware(hardware)};}catch(e){return {available:false,source:script,reason:'Hardware-Probe fehlgeschlagen: '+e.message};}}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))probePaKaChiHardware().then(x=>console.log(JSON.stringify(x,null,2))).catch(e=>console.log(JSON.stringify({available:false,reason:e.message})));
