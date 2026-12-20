import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {createProviderGateway,gatewayInternals} from '../server/local/gateway.mjs';

test('gateway rejects private, reserved and documentation IPv4 ranges',()=>{
 for(const ip of ['0.0.0.1','10.0.0.1','100.64.0.1','127.0.0.1','169.254.1.1','172.16.0.1','192.0.2.1','192.168.1.1','198.18.0.1','198.51.100.1','203.0.113.1','224.0.0.1','240.0.0.1'])assert.equal(gatewayInternals.isPublicIPv4(ip),false,ip);
 for(const ip of ['1.1.1.1','8.8.8.8','93.184.216.34'])assert.equal(gatewayInternals.isPublicIPv4(ip),true,ip);
});
test('gateway permits pinned loopback HTTP for local model services only',async()=>{
 const server=createServer((_req,res)=>{res.setHeader('content-type','application/json');res.end(JSON.stringify({models:[{name:'local-model'}]}));});
 server.listen(0,'127.0.0.1');await once(server,'listening');const endpoint='http://127.0.0.1:'+server.address().port;
 try{const gateway=createProviderGateway();assert.deepEqual(await gateway.discover({adapter:'ollama',endpoint}),['local-model']);}
 finally{server.closeAllConnections();await new Promise((resolve,reject)=>server.close(error=>error?reject(error):resolve()));}
});
test('gateway rejects HTTP remote endpoints, IPv6 public targets and invalid routes before request',async()=>{
 const gateway=createProviderGateway({fetcher:async()=>{throw Error('must-not-connect');}});
 await assert.rejects(gateway.discover({adapter:'ollama',endpoint:'http://example.com'}),{message:'gateway-https-required'});
 await assert.rejects(gateway.discover({adapter:'ollama',endpoint:'http://192.168.1.10:11434'}),{message:'gateway-private-address'});
 await assert.rejects(gateway.discover({adapter:'ollama',endpoint:'http://[2001:4860:4860::8888]'}),{message:'gateway-ipv6-not-allowed'});
 await assert.rejects(gateway.discover({adapter:'custom-rigging',endpoint:'https://example.com'}),{message:'unsupported-adapter'});
});
test('gateway uses fixed GET route, strips cookies and never follows redirects',async()=>{
 let request;
 const gateway=createProviderGateway({fetcher:async(url,init)=>{request={url,init};return new Response(JSON.stringify({models:[]}),{headers:{'content-type':'application/json'}});}});
 assert.deepEqual(await gateway.discover({adapter:'ollama',endpoint:'http://localhost:11434'}),[]);
 assert.equal(request.url,'http://localhost:11434/api/tags');
 assert.equal(request.init.method,'GET');assert.equal(request.init.credentials,'omit');assert.equal(request.init.redirect,'error');
 assert.equal(request.init.headers.Cookie,undefined);
});
