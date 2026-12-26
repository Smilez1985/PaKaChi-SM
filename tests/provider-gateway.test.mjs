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
 await assert.rejects(gateway.discover({adapter:'ollama',endpoint:'http://example.com'}),{message:'gateway-blocked'});
 await assert.rejects(gateway.discover({adapter:'ollama',endpoint:'http://192.168.1.10:11434'}),{message:'gateway-blocked'});
 await assert.rejects(gateway.discover({adapter:'ollama',endpoint:'http://[2001:4860:4860::8888]'}),{message:'gateway-blocked'});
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

test('gateway accepts public IPv6 but rejects private, link-local, multicast and documentation ranges',()=>{
 for(const ip of ['::1','fc00::1','fe80::1','ff02::1','2001:db8::1','2001:0::1','2001:2::1','2002::1','3fff::1','::ffff:8.8.8.8'])assert.equal(gatewayInternals.isPublicIPv6(ip),false,ip);
 for(const ip of ['2606:4700:4700::1111','2001:4860:4860::8888','2a00:1450:4001::1'])assert.equal(gatewayInternals.isPublicIPv6(ip),true,ip);
});
test('DNS validation rejects mixed public/private answers and pins a validated public address',async()=>{
 const mixed=async()=>[{address:'1.1.1.1',family:4},{address:'10.0.0.1',family:4}];
 await assert.rejects(gatewayInternals.resolvePinned('provider.example',mixed),{message:'gateway-blocked'});
 const publicOnly=async()=>[{address:'2606:4700:4700::1111',family:6}];
 assert.deepEqual(await gatewayInternals.resolvePinned('provider.example',publicOnly),{address:'2606:4700:4700::1111',family:6,local:false});
 const lookalike=async()=>[{address:'127.0.0.1',family:4}];
 await assert.rejects(gatewayInternals.resolvePinned('localhost.attacker.example',lookalike),{message:'gateway-blocked'});
});
test('tunnel download capability constructs only the official fixed GitHub release URLs',async()=>{
 const requests=[],gateway=createProviderGateway({releaseFetcher:async(url,init,max)=>{requests.push({url,init,max});return Response.json({ok:true});}});
 await gateway.fetchTunnelReleaseMetadata();await gateway.downloadTunnelRelease({tag:'v1.2.3',platform:'windows',arch:'amd64'});
 assert.equal(requests[0].url,'https://api.github.com/repos/openai/tunnel-client/releases/latest');assert.equal(requests[0].max,2*1024*1024);
 assert.equal(requests[1].url,'https://github.com/openai/tunnel-client/releases/download/v1.2.3/tunnel-client-v1.2.3-windows-amd64.zip');assert.equal(requests[1].max,80*1024*1024);
 await assert.rejects(gateway.downloadTunnelRelease({tag:'v1.2.3/../../evil',platform:'windows',arch:'amd64'}),{message:'gateway-blocked'});
});
