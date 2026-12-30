import {readFile,rm} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {refreshHardwareInventory,readHardwareInventory} from './inventory.mjs';
import {probePaKaChiHardware,parsePaKaChiHardwareProfile} from '../hardware-probe-adapter.mjs';

export function stableProfile(p){const {warnings,...rest}=p;return {...rest,gpus:p.gpus.map(({freeVramBytes,...g})=>g)};}
export async function refreshPaKaChiHardware({root=process.cwd(),probe=probePaKaChiHardware}={}){
 const raw=join(root,'.pakachi','hardware','probe.json');
 let cached=false;try{await readHardwareInventory({root});cached=true;}catch{}
 let seed=null;
 if(!cached){try{seed=parsePaKaChiHardwareProfile(JSON.parse(await readFile(raw,'utf8')));}catch{}}
 const run=async(signature=false)=>{const r=await probe({root,signature});if(!r.available)throw Error(r.reason);return r.hardware;};
 const signature=await run(true);
 const result=await refreshHardwareInventory({root,readSignature:async()=>signature,probe:async()=>seed&&JSON.stringify(stableProfile(seed))===JSON.stringify(stableProfile(signature))?seed:run(false)});
 if(seed)await rm(raw,{force:true});
 return result;
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){const i=process.argv.indexOf('--root');const root=i>=0?resolve(process.argv[i+1]):process.cwd();refreshPaKaChiHardware({root}).then(x=>console.log(JSON.stringify(x))).catch(e=>{console.error(e.message);process.exitCode=1;});}
