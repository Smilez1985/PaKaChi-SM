import {DiscoveryError} from './provider-discovery.ts';
import type {ProviderConnection} from './provider-discovery.ts';
type GatewayOptions={token?:string;signal?:AbortSignal;timeoutMs?:number};
export async function discoverModelsViaGateway(connection:ProviderConnection,options:GatewayOptions={}):Promise<string[]>{
 const signal=options.signal;if(signal?.aborted)throw new DiscoveryError('cancelled');
 if(typeof document==='undefined'||!document.querySelector('meta[name="pakachi-local-runtime"]'))throw new DiscoveryError('gateway-unavailable');
 const timeout=options.timeoutMs??10000;if(!Number.isFinite(timeout)||timeout<1||timeout>60000)throw new DiscoveryError('timeout');
 const controller=new AbortController();let timedOut=false;const abort=()=>controller.abort();signal?.addEventListener('abort',abort,{once:true});const timer=setTimeout(()=>{timedOut=true;controller.abort();},timeout);
 try{
  const bootstrap=await fetch('/api/local/bootstrap',{method:'GET',credentials:'same-origin',cache:'no-store',redirect:'error',signal:controller.signal});
  if(!bootstrap.ok)throw new DiscoveryError('gateway-unavailable');
  const session=await bootstrap.json() as {csrf?:unknown};if(typeof session.csrf!=='string'||! /^[a-f0-9]{64}$/.test(session.csrf))throw new DiscoveryError('gateway-unavailable');
  const response=await fetch('/api/local/provider-discovery',{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',signal:controller.signal,headers:{'Content-Type':'application/json','X-PaKaChi-Local':session.csrf},body:JSON.stringify({adapter:connection.adapter,endpoint:connection.endpoint,...(options.token?{token:options.token}:{})})});
  let payload:{models?:unknown;error?:unknown};try{payload=await response.json() as typeof payload;}catch{throw new DiscoveryError('network');}
  if(!response.ok){if(typeof payload.error==='string'&&payload.error.startsWith('gateway-'))throw new DiscoveryError('gateway-blocked');if(response.status===401||response.status===403)throw new DiscoveryError('gateway-unavailable');throw new DiscoveryError('network');}
  if(!Array.isArray(payload.models)||payload.models.length>5000||payload.models.some(id=>typeof id!=='string'||!id.trim()||id.length>160))throw new DiscoveryError('invalid-response');
  return payload.models as string[];
 }catch(error){if(controller.signal.aborted)throw new DiscoveryError(timedOut?'timeout':'cancelled');throw error instanceof DiscoveryError?error:new DiscoveryError('network');}
 finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);}
}
