import {lookup} from 'node:dns/promises';
import {isIP} from 'node:net';
import https from 'node:https';
import {createHash,randomUUID} from 'node:crypto';
import {createReadStream,createWriteStream} from 'node:fs';
import {mkdir,open,rename,rm,readFile,stat} from 'node:fs/promises';
import {join,dirname} from 'node:path';
import {Transform} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {gatewayInternals} from './gateway.mjs';

export const TRIPOSR_REVISION='2ba2f5591f8eb0821784764ab9ab99a12e1abb08';
const FILES=Object.freeze([
 {path:'config.yaml',urlPath:'config.yaml',maxBytes:1024*1024,gitBlobSha1:'fa3e59a701f02679bd1dca02fbaf97306174d291'},
 {path:'model.ckpt',urlPath:'model.ckpt',maxBytes:2*1024*1024*1024,sha256:'429e2c6b22a0923967459de24d67f05962b235f79cde6b032aa7ed2ffcd970ee'},
 {path:'facebook/dino-vitb16/config.json',url:'https://huggingface.co/facebook/dino-vitb16/resolve/f205d5d8e640a89a2b8ef0369670dfc37cc07fc2/config.json',maxBytes:1024*1024,gitBlobSha1:'77374d76174bf4b940cc485b61568ff27fcbbc0d'},\n {path:'rembg/u2net.onnx',url:'https://github.com/danielgatis/rembg/releases/download/v0.0.0/u2net.onnx',maxBytes:220*1024*1024,md5:'60024c5c889badc19c04ad937298a77b'}
]);
const ALLOWED_HOSTS=new Set(['github.com','release-assets.githubusercontent.com','objects.githubusercontent.com','huggingface.co','cas-server.xethub.hf.co','cas-server.xethub-eu.hf.co','transfer.xethub.hf.co','transfer.xethub-eu.hf.co','us.aws.cdn.hf.co','us.gcp.cdn.hf.co','cdn-lfs-us-1.hf.co','cdn-lfs-eu-1.hf.co']);
const gitBlobHash=bytes=>createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');
async function hashFile(path,algorithm){const hash=createHash(algorithm);let size=0;for await(const chunk of createReadStream(path)){size+=chunk.length;hash.update(chunk);}return {size,digest:hash.digest('hex')};}

function requestHttps(url,{resolver=lookup,signal,pinned}={}){
 return new Promise(async(resolve,reject)=>{
  try{
   const host=url.hostname.toLowerCase();
   if(url.protocol!=='https:'||url.username||url.password||!ALLOWED_HOSTS.has(host))throw new Error('triposr-download-host-blocked');
   const resolved=pinned??await gatewayInternals.resolvePinned(host,resolver);
   const req=https.request(url,{method:'GET',agent:false,lookup:(_host,_options,callback)=>callback(null,resolved.address,resolved.family),servername:isIP(host)?undefined:host,headers:{'User-Agent':'PaKaChi-SM/TripoSR-assets','Accept':'application/octet-stream'},timeout:30000},res=>resolve({statusCode:res.statusCode??0,headers:res.headers,body:res}));
   const abort=()=>req.destroy(new Error('triposr-download-aborted'));
   if(signal?.aborted){abort();return;}
   signal?.addEventListener('abort',abort,{once:true});
   req.once('close',()=>signal?.removeEventListener('abort',abort));
   req.on('timeout',()=>req.destroy(new Error('triposr-download-timeout')));
   req.on('error',reject);req.end();
  }catch(error){reject(error);}
 });
}
async function fetchFile(url,{resolver=lookup,requestImpl,signal,maxBytes,destination,sha256,md5,gitBlobSha1}){
 let current=new URL(url),response;
 for(let redirects=0;redirects<=5;redirects++){
  signal?.throwIfAborted();
  const host=current.hostname.toLowerCase();
  if(current.protocol!=='https:'||current.username||current.password||!ALLOWED_HOSTS.has(host))throw new Error('triposr-download-host-blocked');
  const pinned=await gatewayInternals.resolvePinned(host,resolver);
  response=await (requestImpl??requestHttps)(current,{resolver,signal,pinned});
  if([301,302,303,307,308].includes(response.statusCode)){
   if(redirects===5)throw new Error('triposr-download-redirect-limit');
   const location=response.headers.location;response.body?.resume?.();
   if(typeof location!=='string')throw new Error('triposr-download-redirect-invalid');
   current=new URL(location,current);continue;
  }
  if(response.statusCode!==200){response.body?.resume?.();throw new Error('triposr-download-http-status');}
  break;
 }
 if(!response?.body)throw new Error('triposr-download-empty-response');
 const declared=Number(response.headers['content-length']);
 if(Number.isFinite(declared)&&declared>maxBytes){response.body.destroy?.();throw new Error('triposr-download-too-large');}
 await mkdir(dirname(destination),{recursive:true});
 const temporary=destination+'.partial-'+process.pid+'-'+randomUUID();
 let size=0;const hash256=createHash('sha256'),hashMd5=md5?createHash('md5'):null,smallChunks=gitBlobSha1?[]:null;
 const meter=new Transform({transform(chunk,_encoding,callback){size+=chunk.length;if(size>maxBytes){callback(new Error('triposr-download-too-large'));return;}hash256.update(chunk);hashMd5?.update(chunk);if(smallChunks)smallChunks.push(Buffer.from(chunk));callback(null,chunk);}});
 try{
  await pipeline(response.body,meter,createWriteStream(temporary,{flags:'wx',mode:0o600}),{signal});
  const digest=hash256.digest('hex');
  if(sha256&&digest!==sha256)throw new Error('triposr-download-checksum-mismatch');\n  const md5Digest=hashMd5?.digest('hex');if(arguments[1]?.md5&&md5Digest!==arguments[1].md5)throw new Error('triposr-download-checksum-mismatch');
  if(gitBlobSha1&&gitBlobHash(Buffer.concat(smallChunks))!==gitBlobSha1)throw new Error('triposr-download-checksum-mismatch');
  const handle=await open(temporary,'r');try{await handle.sync();}finally{await handle.close();}
  await rename(temporary,destination);
  return {bytes:size,...(sha256?{sha256:digest}:md5Digest?{md5:md5Digest}:{})};
 }catch(error){response.body.destroy?.();await rm(temporary,{force:true}).catch(()=>{});throw error;}
}

/** Verifies the pinned assets without loading the multi-gigabyte checkpoint into memory. */
export async function verifyTripoSRAssets(directory){
 const result={revision:TRIPOSR_REVISION,files:[]};
 for(const item of FILES){
  const path=join(directory,item.path),measured=await hashFile(path,item.sha256?'sha256':item.md5?'md5':'sha1');
  if(!measured.size||measured.size>item.maxBytes)throw new Error('triposr-assets-missing-or-invalid');
  if(item.sha256){if(measured.digest!==item.sha256)throw new Error('triposr-assets-checksum-mismatch');}
  else if(item.md5?measured.digest!==item.md5:gitBlobHash(await readFile(path))!==item.gitBlobSha1)throw new Error('triposr-assets-checksum-mismatch');
  result.files.push({path:item.path,status:'verified',bytes:measured.size});
 }
 return result;
}

/** Fetches only the pinned public TripoSR assets; never accepts URLs or filenames from callers. */
export async function ensureTripoSRAssets(directory,{resolver=lookup,requestImpl,signal}={}){
 await mkdir(directory,{recursive:true});
 const result={revision:TRIPOSR_REVISION,files:[]};
 for(const item of FILES){
  signal?.throwIfAborted();
  const destination=join(directory,item.path);let valid=false;
  try{
   const measured=await hashFile(destination,item.sha256?'sha256':item.md5?'md5':'sha1');
   if(measured.size>0&&measured.size<=item.maxBytes){
    valid=item.sha256?measured.digest===item.sha256:item.md5?measured.digest===item.md5:gitBlobHash(await readFile(destination))===item.gitBlobSha1;
   }
  }catch{}
  if(!valid){
   const url=item.url??`https://huggingface.co/stabilityai/TripoSR/resolve/${TRIPOSR_REVISION}/${item.urlPath}`;
   const downloaded=await fetchFile(url,{resolver,requestImpl,signal,maxBytes:item.maxBytes,destination,sha256:item.sha256,md5:item.md5,gitBlobSha1:item.gitBlobSha1});
   result.files.push({path:item.path,status:'downloaded',...downloaded});
  }else result.files.push({path:item.path,status:'verified'});
 }
 return result;
}
export const tripoSRAssetInternals=Object.freeze({ALLOWED_HOSTS,FILES,gitBlobHash,fetchFile,hashFile});
