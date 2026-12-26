import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Window} from 'happy-dom';
import {discoverModelsViaGateway} from '../src/local-gateway-client.ts';
test('browser discovery uses only the authenticated local Gateway',async()=>{
 const w=new Window();Object.assign(globalThis,{window:w,document:w.document});const meta=document.createElement('meta');meta.name='pakachi-local-runtime';meta.content='1';document.head.append(meta);
 const original=globalThis.fetch;const calls:any[]=[];
 globalThis.fetch=async(input,init)=>{calls.push({url:String(input),init});if(calls.length===1)return Response.json({csrf:'a'.repeat(64)});return Response.json({models:['local-model']});};
 try{assert.deepEqual(await discoverModelsViaGateway({adapter:'ollama',endpoint:'http://localhost:11434'},{token:'session-token'}),['local-model']);assert.deepEqual(calls.map(x=>x.url),['/api/local/bootstrap','/api/local/provider-discovery']);assert.deepEqual(JSON.parse(calls[1].init.body),{adapter:'ollama',endpoint:'http://localhost:11434',token:'session-token'});assert.equal(calls[1].init.credentials,'same-origin');assert.equal(calls[1].init.redirect,'error');assert.equal(calls[1].init.headers['X-PaKaChi-Local'],'a'.repeat(64));}
 finally{globalThis.fetch=original;w.happyDOM.abort();}
});
test('browser discovery fails closed without the local runtime and on Gateway policy denial',async()=>{
 const w=new Window();Object.assign(globalThis,{window:w,document:w.document});const original=globalThis.fetch;let calls=0;globalThis.fetch=async()=>{calls++;return Response.json({csrf:'b'.repeat(64)});};
 try{await assert.rejects(discoverModelsViaGateway({adapter:'ollama',endpoint:'http://localhost:11434'}),{message:'gateway-unavailable'});assert.equal(calls,0);const meta=document.createElement('meta');meta.name='pakachi-local-runtime';document.head.append(meta);globalThis.fetch=async()=>{calls++;return calls===1?Response.json({csrf:'b'.repeat(64)}):Response.json({error:'gateway-blocked'},{status:400});};await assert.rejects(discoverModelsViaGateway({adapter:'ollama',endpoint:'http://192.168.1.1'}),{message:'gateway-blocked'});}
 finally{globalThis.fetch=original;w.happyDOM.abort();}
});
