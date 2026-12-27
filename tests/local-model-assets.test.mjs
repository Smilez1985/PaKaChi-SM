import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm,stat,readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Readable} from 'node:stream';
import {createHash} from 'node:crypto';
import {tripoSRAssetInternals} from '../server/local/model-assets.mjs';

const bytes=Buffer.from('test-model-weights');
const sha256=createHash('sha256').update(bytes).digest('hex');
const resolver=async()=>[{address:'1.1.1.1',family:4}];
test('streamed TripoSR download verifies SHA-256 and atomically activates the file',async t=>{
 const root=await mkdtemp(join(tmpdir(),'pakachi-triposr-assets-'));t.after(()=>rm(root,{recursive:true,force:true}));
 const destination=join(root,'model.ckpt');
 const requestImpl=async()=>({statusCode:200,headers:{'content-length':String(bytes.length)},body:Readable.from([bytes.subarray(0,5),bytes.subarray(5)])});
 const result=await tripoSRAssetInternals.fetchFile(new URL('https://huggingface.co/stabilityai/TripoSR/resolve/pinned/model.ckpt'),{resolver,requestImpl,maxBytes:1024,destination,sha256});
 assert.equal(result.bytes,bytes.length);assert.equal(result.sha256,sha256);assert.deepEqual(await readFile(destination),bytes);
 assert.deepEqual((await readdir(root)).sort(),['model.ckpt']);
});
test('TripoSR downloader revalidates every redirect and rejects unknown hosts',async t=>{
 const root=await mkdtemp(join(tmpdir(),'pakachi-triposr-block-'));t.after(()=>rm(root,{recursive:true,force:true}));
 let calls=0;
 const requestImpl=async()=>{calls++;return {statusCode:302,headers:{location:'https://evil.example/weights'},body:Readable.from([])};};
 await assert.rejects(tripoSRAssetInternals.fetchFile(new URL('https://huggingface.co/start'),{resolver,requestImpl,maxBytes:1024,destination:join(root,'model.ckpt'),sha256}),/triposr-download-host-blocked/);
 assert.equal(calls,1);await assert.rejects(stat(join(root,'model.ckpt')));
});
test('TripoSR downloader rejects mixed public/private DNS before opening a socket',async t=>{
 const root=await mkdtemp(join(tmpdir(),'pakachi-triposr-dns-'));t.after(()=>rm(root,{recursive:true,force:true}));
 await assert.rejects(tripoSRAssetInternals.fetchFile(new URL('https://huggingface.co/start'),{resolver:async()=>[{address:'1.1.1.1',family:4},{address:'10.0.0.2',family:4}],requestImpl:async()=>{throw Error('must-not-request');},maxBytes:1024,destination:join(root,'model.ckpt'),sha256}),/gateway-blocked/);
});
test('TripoSR downloader rejects oversized responses and deletes partial files',async t=>{
 const root=await mkdtemp(join(tmpdir(),'pakachi-triposr-size-'));t.after(()=>rm(root,{recursive:true,force:true}));
 const requestImpl=async()=>({statusCode:200,headers:{'content-length':'2048'},body:Readable.from([Buffer.alloc(2048)])});
 await assert.rejects(tripoSRAssetInternals.fetchFile(new URL('https://huggingface.co/start'),{resolver,requestImpl,maxBytes:1024,destination:join(root,'model.ckpt'),sha256}),/triposr-download-too-large/);
 assert.deepEqual(await readdir(root),[]);
});

test('rembg U2Net download validates its pinned MD5 checksum',async t=>{
 const root=await mkdtemp(join(tmpdir(),'pakachi-rembg-assets-'));t.after(()=>rm(root,{recursive:true,force:true}));
 const model=Buffer.from('fixture-u2net-model'),md5=createHash('md5').update(model).digest('hex');
 const result=await tripoSRAssetInternals.fetchFile(new URL('https://github.com/danielgatis/rembg/releases/download/v0.0.0/u2net.onnx'),{resolver,requestImpl:async()=>({statusCode:200,headers:{'content-length':String(model.length)},body:Readable.from([model])}),maxBytes:1024,destination:join(root,'u2net.onnx'),md5});
 assert.equal(result.md5,md5);assert.deepEqual(await readFile(join(root,'u2net.onnx')),model);
});
