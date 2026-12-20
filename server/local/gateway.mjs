import {lookup} from 'node:dns/promises';
import {isIP} from 'node:net';
import http from 'node:http';
import https from 'node:https';
import {modelListURL,discoverModels,DiscoveryError} from '../../src/provider-discovery.ts';
import {ensureTripoSRAssets,TRIPOSR_REVISION} from './model-assets.mjs';

const MAX_BYTES=1024*1024;
const LOCAL_NAMES=new Set(['localhost','localhost.localdomain']);
function ipv4Number(value){return value.split('.').reduce((n,part)=>(n*256+Number(part))>>>0,0)>>>0;}
function isPublicIPv4(value){
 const n=ipv4Number(value),inRange=(base,mask)=>((n&mask)>>>0)===(base>>>0);
 const ranges=[
  ['0.0.0.0',0xff000000],['10.0.0.0',0xff000000],['100.64.0.0',0xffc00000],
  ['127.0.0.0',0xff000000],['169.254.0.0',0xffff0000],['172.16.0.0',0xfff00000],
  ['192.0.0.0',0xffffff00],['192.0.2.0',0xffffff00],['192.88.99.0',0xffffff00],
  ['192.168.0.0',0xffff0000],['198.18.0.0',0xfffe0000],['198.51.100.0',0xffffff00],
  ['203.0.113.0',0xffffff00],['224.0.0.0',0xf0000000],['240.0.0.0',0xf0000000],
 ];
 return !ranges.some(([base,mask])=>inRange(ipv4Number(base),mask));
}
function normalizeHost(value){return value.replace(/^\[|\]$/g,'').toLowerCase();}
function ipv6Groups(value){const halves=value.toLowerCase().split('::');if(halves.length>2)return null;const left=halves[0]?halves[0].split(':'):[],right=halves.length===2&&halves[1]?halves[1].split(':'):[];const missing=8-left.length-right.length;if(missing<(halves.length===2?1:0))return null;const all=[...left,...Array(missing).fill('0'),...right];if(all.length!==8||all.some(part=>! /^[0-9a-f]{1,4}$/.test(part)))return null;return all.map(part=>parseInt(part,16));}
function isPublicIPv6(value){if(value.includes('%')||isIP(value)!==6)return false;const groups=ipv6Groups(value);if(!groups)return false;const first=groups[0],second=groups[1];if(first<0x2000||first>0x3fff)return false;if(first===0x2001&&(second===0x0000||second===0x0002||second===0x0db8||(second&0xfff0)===0x0010))return false;if(first===0x2002||first===0x3fff)return false;return true;}
function isLocalAddress(address){return address==='127.0.0.1'||address==='::1'||address.startsWith('127.');}
function validateTarget(value){
 const target=new URL(value),host=normalizeHost(target.hostname),family=isIP(host);
 if(!['http:','https:'].includes(target.protocol)||target.username||target.password||target.hash)throw new DiscoveryError('gateway-blocked');
 if(family===4&&!isLocalAddress(host)&&!isPublicIPv4(host))throw new DiscoveryError('gateway-blocked');
 if(family===6&&host!=='::1'&&!isPublicIPv6(host))throw new DiscoveryError('gateway-blocked');
 const local=family?isLocalAddress(host):LOCAL_NAMES.has(host);
 if(!local&&target.protocol!=='https:')throw new DiscoveryError('gateway-blocked');
 return {target,host,local,family};
}
async function resolvePinned(hostname,resolver=lookup){
 const host=normalizeHost(hostname),family=isIP(host);
 if(family===4){if(isLocalAddress(host))return {address:host,family:4,local:true};if(!isPublicIPv4(host))throw Error('gateway-private-address');return {address:host,family:4,local:false};}
 if(family===6){if(host==='::1')return {address:'::1',family:6,local:true};throw Error('gateway-ipv6-not-allowed');}
 if(LOCAL_NAMES.has(host)){
  const records=await resolver(host,{all:true,verbatim:true});
  if(!records.length||records.some(record=>!isLocalAddress(record.address)))throw new DiscoveryError('gateway-blocked');
  const chosen=records.find(record=>record.family===4)??records[0];return {...chosen,local:true};
 }
 const records=await resolver(host,{all:true,verbatim:true});
 if(!records.length||records.some(record=>!(record.family===4?isPublicIPv4(record.address):record.family===6&&isPublicIPv6(record.address))))throw new DiscoveryError('gateway-blocked');
 const chosen=records.find(record=>record.family===4)??records[0];return {...chosen,local:false};
}
function pinnedFetch(url,init={},maxBytes=MAX_BYTES,resolver=lookup){
 const {target,host,local}=validateTarget(url);
 return (async()=>{
  const pinned=await resolvePinned(host,resolver);
  if(pinned.local!==local)throw new DiscoveryError('gateway-blocked');
  if(local&&init.headers?.Authorization&&target.protocol!=='https:'&&!['localhost','127.0.0.1','::1'].includes(host)&&!host.startsWith('127.'))throw new DiscoveryError('gateway-blocked');
  const transport=target.protocol==='https:'?https:http;
  return await new Promise((resolve,reject)=>{
   let settled=false;const finish=(fn,value)=>{if(settled)return;settled=true;init.signal?.removeEventListener('abort',abort);fn(value);};
   const req=transport.request(target,{method:'GET',headers:init.headers,agent:false,lookup:(_host,_options,callback)=>callback(null,pinned.address,pinned.family),...(target.protocol==='https:'?{servername:isIP(host)?undefined:host}:{}) ,timeout:10000},res=>{
    const chunks=[];let size=0;
    res.on('data',chunk=>{size+=chunk.length;if(size>maxBytes){req.destroy(Error('gateway-response-too-large'));return;}chunks.push(chunk);});
    res.on('end',()=>{const headers=new Headers();for(const name of ['content-type','content-length'])if(res.headers[name])headers.set(name,String(res.headers[name]));finish(resolve,new Response(Buffer.concat(chunks),{status:res.statusCode??502,headers}));});
    res.on('error',error=>finish(reject,error));
   });
   const abort=()=>req.destroy(Error('gateway-aborted'));
   if(init.signal?.aborted){abort();return;}
   init.signal?.addEventListener('abort',abort,{once:true});
   req.on('timeout',()=>req.destroy(Error('gateway-timeout')));
   req.on('error',error=>finish(reject,error));
   req.end();
  });
 })();
}

/** Narrow typed provider discovery capability; no generic URL proxy, method or caller-controlled headers. */
export function createProviderGateway({fetcher,releaseFetcher,resolver=lookup,modelAssetOptions={}}={}){
 const secureFetch=(url,init)=>pinnedFetch(url,init,MAX_BYTES,resolver),secureRelease=(url,init,maxBytes)=>pinnedFetch(url,init,maxBytes,resolver);
 const guardedFetch=(url,init)=>{validateTarget(url);return (fetcher??secureFetch)(url,init);};
 const download=(url,init,maxBytes)=>(releaseFetcher??secureRelease)(url,init,maxBytes);
 return Object.freeze({
  async discover(input,{signal,timeoutMs}={}){
   const connection={adapter:input.adapter,endpoint:input.endpoint};
   modelListURL(connection);
   return discoverModels(connection,{token:input.token,signal,timeoutMs,fetcher:guardedFetch});
  },
  async ensureTripoSRAssets(directory,{signal}={}){return ensureTripoSRAssets(directory,{...modelAssetOptions,resolver,signal});},
  tripoSRRevision:TRIPOSR_REVISION,
  async fetchTunnelReleaseMetadata(){return download('https://api.github.com/repos/openai/tunnel-client/releases/latest',{headers:{Accept:'application/vnd.github+json','User-Agent':'PaKaChi-SM'},signal:AbortSignal.timeout(30000)},2*1024*1024);},
  async downloadTunnelRelease({tag,platform,arch}){
   if(!/^v[0-9]+\.[0-9]+\.[0-9]+$/.test(tag)||!['windows','linux','darwin'].includes(platform)||!['amd64','arm64'].includes(arch))throw new DiscoveryError('gateway-blocked');
   const name=`tunnel-client-${tag}-${platform}-${arch}.zip`,url=`https://github.com/openai/tunnel-client/releases/download/${tag}/${name}`;
   return download(url,{headers:{'User-Agent':'PaKaChi-SM'},signal:AbortSignal.timeout(120000)},80*1024*1024);
  }
 });
}
export const gatewayInternals=Object.freeze({isPublicIPv4,isPublicIPv6,resolvePinned,validateTarget});
