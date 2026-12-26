import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createLocalApplication} from '../server/local/app.mjs';

test('local provider-discovery capability requires the authenticated loopback session and CSRF token',async t=>{
 const directory=await mkdtemp(join(tmpdir(),'pakachi-gateway-')),dist=join(directory,'dist');await mkdir(dist);await writeFile(join(dist,'index.html'),'<html><head></head><body>local</body></html>');
 const app=await createLocalApplication({directory,dist,seed:false}),url=await app.listen(0);
 t.after(async()=>{await app.close();await rm(directory,{recursive:true,force:true});});
 const unauthorized=await fetch(url+'/api/local/provider-discovery',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({adapter:'ollama',endpoint:'http://127.0.0.1:11434'})});
 assert.equal(unauthorized.status,401);
 const home=await fetch(url),cookie=home.headers.get('set-cookie').split(';')[0],bootstrap=await(await fetch(url+'/api/local/bootstrap',{headers:{Cookie:cookie}})).json();
 const missingCsrf=await fetch(url+'/api/local/provider-discovery',{method:'POST',headers:{Cookie:cookie,Origin:url,'Content-Type':'application/json'},body:JSON.stringify({adapter:'ollama',endpoint:'http://127.0.0.1:11434'})});
 assert.equal(missingCsrf.status,403);
 const fixture=createServer((_req,res)=>{res.setHeader('content-type','application/json');res.end(JSON.stringify({models:[{name:'gateway-model'}]}));});
 fixture.listen(0,'127.0.0.1');await once(fixture,'listening');const endpoint='http://127.0.0.1:'+fixture.address().port;
 try{
  const response=await fetch(url+'/api/local/provider-discovery',{method:'POST',headers:{Cookie:cookie,Origin:url,'X-PaKaChi-Local':bootstrap.csrf,'Content-Type':'application/json'},body:JSON.stringify({adapter:'ollama',endpoint,token:'never-return-this'})});
  assert.equal(response.status,200);assert.deepEqual(await response.json(),{models:['gateway-model']});
  for(const blocked of ['http://192.168.1.1:11434','http://8.8.8.8:11434']) {
   const result=await fetch(url+'/api/local/provider-discovery',{method:'POST',headers:{Cookie:cookie,Origin:url,'X-PaKaChi-Local':bootstrap.csrf,'Content-Type':'application/json'},body:JSON.stringify({adapter:'ollama',endpoint:blocked})});
   assert.equal(result.status,400);
  }
 }finally{fixture.closeAllConnections();await new Promise((resolve,reject)=>fixture.close(error=>error?reject(error):resolve()));}
});

test('TripoSR asset preparation is local-session/CSRF protected and fails closed on private DNS',async t=>{
 const directory=await mkdtemp(join(tmpdir(),'pakachi-model-gateway-')),dist=join(directory,'dist');await mkdir(dist);await writeFile(join(dist,'index.html'),'<html><head></head><body>local</body></html>');
 let requests=0;
 const app=await createLocalApplication({directory,dist,seed:false,gateway:{resolver:async()=>[{address:'1.1.1.1',family:4},{address:'10.0.0.8',family:4}],modelAssetOptions:{requestImpl:async()=>{requests++;throw Error('must-not-request');}}}});
 const url=await app.listen(0);
 t.after(async()=>{await app.close();await rm(directory,{recursive:true,force:true});});
 const unauthorized=await fetch(url+'/api/local/triposr-assets',{method:'POST'});
 assert.equal(unauthorized.status,401);
 const home=await fetch(url),cookie=home.headers.get('set-cookie').split(';')[0],bootstrap=await(await fetch(url+'/api/local/bootstrap',{headers:{Cookie:cookie}})).json();
 const missingCsrf=await fetch(url+'/api/local/triposr-assets',{method:'POST',headers:{Cookie:cookie,Origin:url}});
 assert.equal(missingCsrf.status,403);
 const blocked=await fetch(url+'/api/local/triposr-assets',{method:'POST',headers:{Cookie:cookie,Origin:url,'X-PaKaChi-Local':bootstrap.csrf,'Content-Type':'application/json'},body:'{}'});
 assert.equal(blocked.status,400);assert.equal(requests,0);
});
