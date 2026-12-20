import {readFile,mkdir,writeFile,rename,rm} from 'node:fs/promises';
import {dirname,resolve} from 'node:path';
import {randomUUID} from 'node:crypto';
import {parseArgs} from 'node:util';
import {pathToFileURL} from 'node:url';

const BACKENDS=new Set(['local','api']);
function cleanString(value,label){if(value===undefined||value===null||value==='')return undefined;if(typeof value!=='string'||value.trim()!==value||value.length>4096)throw new Error(`Ungültiger Installer-State: ${label}.`);return value;}
function validate(value){
 if(!value||typeof value!=='object'||Array.isArray(value)||value.version!==1)throw new Error('Installer-State ist ungültig oder hat eine nicht unterstützte Version.');
 if(value.backend!==null&&!BACKENDS.has(value.backend))throw new Error('Installer-State enthält ein ungültiges Backend.');
 const result={version:1,backend:value.backend??null};
 const repo=cleanString(value.tripoRepo,'tripoRepo'),python=cleanString(value.python,'python'),apiProfile=cleanString(value.apiProfile,'apiProfile');
 if(repo)result.tripoRepo=resolve(repo);
 if(python)result.python=resolve(python);
 if(apiProfile)result.apiProfile=apiProfile;
 return result;
}
export async function readInstallerState(file){
 try{return validate(JSON.parse(await readFile(file,'utf8')));}
 catch(error){if(error.code==='ENOENT')return {version:1,backend:null};throw error;}
}
/** Atomic state replacement; only installer-owned settings are written, never credentials or user projects. */
export async function writeInstallerState(file,patch){
 if(!patch||typeof patch!=='object'||Array.isArray(patch))throw new Error('Installer-State-Änderung muss ein Objekt sein.');
 const previous=await readInstallerState(file);
 const next=validate({...previous,...patch,version:1});
 await mkdir(dirname(resolve(file)),{recursive:true});
 const target=resolve(file),temporary=target+'.'+randomUUID()+'.tmp';
 try{await writeFile(temporary,JSON.stringify(next,null,2)+'\n',{encoding:'utf8',flag:'wx',mode:0o600});await rename(temporary,target);}
 catch(error){await rm(temporary,{force:true}).catch(()=>{});throw error;}
 return next;
}
async function main(){
 const {values}=parseArgs({options:{file:{type:'string',default:'.pakachi/installer-state.json'},backend:{type:'string'},repo:{type:'string'},python:{type:'string'},'api-profile':{type:'string'},show:{type:'boolean'}},strict:true});
 if(values.show){console.log(JSON.stringify(await readInstallerState(values.file)));return;}
 const patch={};if(values.backend!==undefined)patch.backend=values.backend;if(values.repo!==undefined)patch.tripoRepo=values.repo;if(values.python!==undefined)patch.python=values.python;if(values['api-profile']!==undefined)patch.apiProfile=values['api-profile'];
 if(!Object.keys(patch).length)throw new Error('Mindestens --backend, --repo, --python oder --api-profile angeben.');
 console.log(JSON.stringify(await writeInstallerState(values.file,patch)));
}
if(process.argv[1]&&import.meta.url===new URL(`file://${resolve(process.argv[1]).replace(/\\/g,'/')}`).href)main().catch(error=>{console.error(error.message);process.exitCode=1;});
