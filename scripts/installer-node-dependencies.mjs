import {readFile,stat,mkdir,writeFile,rename,rm} from 'node:fs/promises';
import {dirname,join,resolve} from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {parseArgs} from 'node:util';
import {pathToFileURL} from 'node:url';

const sha256=bytes=>createHash('sha256').update(bytes).digest('hex');
const exists=async path=>{try{return (await stat(path)).isFile();}catch{return false;}};

/** Reuse node_modules only when the exact lockfile and Node major version match the last successful npm ci. */
export async function inspectNodeDependencies({root=process.cwd(),nodeMajor=Number(process.versions.node.split('.')[0])}={}) {
 const app=resolve(root),lockPath=join(app,'package-lock.json'),markerPath=join(app,'.pakachi','node-dependencies.json');
 const lock=await readFile(lockPath);
 const lockHash=sha256(lock);
 let marker=null;
 try{marker=JSON.parse(await readFile(markerPath,'utf8'));}catch{}
 const modulesLock=await exists(join(app,'node_modules','.package-lock.json'));
 const valid=marker?.version===1&&marker.packageLockSha256===lockHash&&marker.nodeMajor===nodeMajor&&modulesLock;
 return {needsInstall:!valid,reason:valid?'lockfile-and-node-version-match':!modulesLock?'node_modules-missing':!marker||marker.version!==1?'install-stamp-invalid':marker.packageLockSha256!==lockHash?'package-lock-changed':marker.nodeMajor!==nodeMajor?'node-major-changed':'install-stamp-invalid',packageLockSha256:lockHash,nodeMajor};
}

/** Record only after npm ci succeeds; state is atomic and contains no credentials. */
export async function recordNodeDependencies({root=process.cwd(),nodeMajor=Number(process.versions.node.split('.')[0])}={}) {
 const app=resolve(root),markerPath=join(app,'.pakachi','node-dependencies.json');
 const lockHash=sha256(await readFile(join(app,'package-lock.json')));
 if(!await exists(join(app,'node_modules','.package-lock.json')))throw new Error('npm ci war erfolgreich, aber node_modules/.package-lock.json fehlt.');
 await mkdir(dirname(markerPath),{recursive:true});
 const temporary=markerPath+'.'+randomUUID()+'.tmp';
 try{
  await writeFile(temporary,JSON.stringify({version:1,packageLockSha256:lockHash,nodeMajor},null,2)+'\n',{encoding:'utf8',flag:'wx',mode:0o600});
  await rename(temporary,markerPath);
 }catch(error){await rm(temporary,{force:true}).catch(()=>{});throw error;}
 return {packageLockSha256:lockHash,nodeMajor};
}

async function main(){
 const {values}=parseArgs({options:{root:{type:'string',default:process.cwd()},check:{type:'boolean'},record:{type:'boolean'}},strict:true});
 if(values.check===values.record)throw new Error('Genau eine Aktion --check oder --record angeben.');
 if(values.check){const state=await inspectNodeDependencies({root:values.root});console.log(state.needsInstall?'install':'skip');}
 else {await recordNodeDependencies({root:values.root});console.log('recorded');}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href)main().catch(error=>{console.error(error.message);process.exitCode=1;});
