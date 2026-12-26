import {spawn,spawnSync} from 'node:child_process';
import {createInterface} from 'node:readline';
import {randomUUID} from 'node:crypto';
import {relative,isAbsolute,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
export function isolationLaunch(python,args,{mode=process.env.PAKACHI_TRIPOSR_NETWORK_MODE||'legacy',platform=process.platform,probe=spawnSync}={}){
 if(mode==='legacy')return {command:python,args,mode:'application-only'};
 if(mode!=='isolated')throw Error('Unknown TripoSR network mode.');
 if(platform!=='linux')throw Error('TripoSR OS network isolation is unavailable on this platform; refusing worker start.');
 // Probe the same namespace operation before launching the model. Never retry directly.
 const result=probe('unshare',['--net','--','true'],{stdio:'ignore',timeout:10000});
 if(result.error||result.status!==0)throw Error('TripoSR network namespace unavailable; refusing worker start.');
 return {command:'unshare',args:['--net','--',python,...args],mode:'linux-network-namespace'};
}
const workerScript=fileURLToPath(new URL('../../scripts/triposr-jsonl-worker.py',import.meta.url));
function within(root,path){
 const target=resolve(path),part=relative(root,target);
 if(isAbsolute(part)||part==='..'||part.startsWith('..'+(process.platform==='win32'?'\\':'/')))throw Error('TripoSR worker path is outside its workspace.');
 return target;
}
export function createTripoSRWorker({python,repo,assets,workspace,device='cpu',onData=()=>{},startupTimeout=180000}={}){
 const root=resolve(workspace);let child=null,ready=null,readyResolve=null,readyReject=null,pending=null,accepting=false,closed=false,stderr='',isolation=null;
 function fail(error){if(readyReject){readyReject(error);readyReject=null;}if(pending){pending.reject(error);pending=null;}}
 function stopProcess(signal='SIGTERM'){const current=child;if(!current)return;child=null;isolation=null;current.kill(signal);if(process.platform==='win32'&&current.pid)spawn('taskkill',['/PID',String(current.pid),'/T','/F'],{windowsHide:true,stdio:'ignore'}).on('error',()=>{});}
 async function start(){
  if(closed)throw Error('TripoSR worker is closed.');
  if(child&&ready)return ready;
  if(!python||!repo||!assets)throw Error('TripoSR worker configuration is incomplete.');
  const launch=isolationLaunch(python,[workerScript,'--repo',resolve(repo),'--assets',resolve(assets),'--workspace',root,'--device',device]);
  ready=new Promise((accept,reject)=>{readyResolve=accept;readyReject=reject;});
  const env={};
  for(const key of ['PATH','PATHEXT','SYSTEMROOT','WINDIR','COMSPEC','HOME','USERPROFILE','LOCALAPPDATA','APPDATA','TEMP','TMP','VIRTUAL_ENV','CONDA_PREFIX','CUDA_PATH','CUDA_HOME','CUDA_VISIBLE_DEVICES','LD_LIBRARY_PATH','DYLD_LIBRARY_PATH'])if(process.env[key])env[key]=process.env[key];
  Object.assign(env,{HF_HUB_OFFLINE:'1',TRANSFORMERS_OFFLINE:'1',HF_DATASETS_OFFLINE:'1',PYTHONNOUSERSITE:'1'});
  child=spawn(launch.command,launch.args,{cwd:resolve(repo),env,shell:false,windowsHide:true,stdio:['pipe','pipe','pipe']});
  const current=child,lines=createInterface({input:current.stdout,crlfDelay:Infinity});
  const startup=ready;
  isolation=launch.mode;
  lines.on('line',line=>{
   if(child!==current)return;
   let message;try{message=JSON.parse(line);}catch{fail(Error('Invalid JSONL from TripoSR worker.'));stopProcess('SIGKILL');return;}
   if(message.type==='ready'){readyResolve?.(message);readyResolve=null;readyReject=null;return;}
   if(message.type==='completed'&&pending?.id===message.id){pending.resolve(message);pending=null;return;}
   if(message.type==='failed'&&pending?.id===message.id){pending.reject(Error(message.error||'TripoSR job failed.'));pending=null;return;}
  });
  current.stderr.on('data',chunk=>{if(child!==current)return;const value=chunk.toString();stderr=(stderr+value).slice(-200000);onData(value);});
  current.once('error',error=>{if(child!==current)return;fail(error);child=null;isolation=null;ready=null;});
  current.once('exit',(code,signal)=>{if(child!==current)return;child=null;isolation=null;fail(Error('TripoSR worker exited ('+(code??signal)+'). '+stderr.slice(-1000)));ready=null;});
  const timer=setTimeout(()=>{if(child===current){fail(Error('TripoSR worker startup timed out.'));stopProcess('SIGKILL');}},startupTimeout);timer.unref?.();
  try{return await startup;}finally{clearTimeout(timer);}
 }
 async function run({image,outputDir,resolution=256,signal,timeout=1800000}={}){
  if(accepting||pending)throw Error('TripoSR worker is busy; jobs are serialized.');
  accepting=true;
  try{
   await start();if(signal?.aborted)throw Error('TripoSR job aborted.');
   const input=within(root,image),output=within(root,outputDir),id=randomUUID();
   return await new Promise((accept,reject)=>{
    const cleanup=()=>{clearTimeout(timer);signal?.removeEventListener('abort',onAbort);};
    const abort=error=>{if(pending?.id!==id)return;pending=null;cleanup();reject(error);stopProcess('SIGKILL');ready=null;};
    const onAbort=()=>abort(Error('TripoSR job aborted.'));
    const timer=setTimeout(()=>abort(Error('TripoSR job timed out.')),timeout);timer.unref?.();
    pending={id,resolve:value=>{cleanup();accept(value);},reject:error=>{cleanup();reject(error);}};
    signal?.addEventListener('abort',onAbort,{once:true});if(signal?.aborted){onAbort();return;}
    child.stdin.write(JSON.stringify({type:'generate',id,image:input,outputDir:output,resolution})+'\n',error=>{if(error)abort(error);});
   });
  }finally{accepting=false;}
 }
 return {start,run,get running(){return Boolean(child);},get isolation(){return child&&!readyResolve?isolation:null;},get busy(){return Boolean(pending);},
  get state(){if(!child)return 'stopped';if(readyResolve)return 'starting';return pending?'busy':'running';},
  async stop(){
   closed=true;
   if(pending){pending.reject(Error('TripoSR worker stopped.'));pending=null;}
   const current=child;
   if(!current){ready=null;return;}
   const exited=new Promise(resolve=>{
    if(current.exitCode!==null||current.signalCode!==null){resolve();return;}
    let forceTimer;
    const finish=()=>{clearTimeout(graceTimer);clearTimeout(forceTimer);resolve();};
    current.once('exit',finish);
    const graceTimer=setTimeout(()=>{
     if(child===current)stopProcess('SIGTERM');
     forceTimer=setTimeout(()=>{if(child===current)stopProcess('SIGKILL');},1500);
     forceTimer.unref?.();
    },5000);
    graceTimer.unref?.();
    try{current.stdin.write('{"type":"stop"}\n',error=>{if(error){if(child===current)stopProcess('SIGTERM');return;}current.stdin.end();});}
    catch{if(child===current)stopProcess('SIGTERM');}
   });
   await exited;
   if(child===current)stopProcess('SIGTERM');
   ready=null;
  }};
}
