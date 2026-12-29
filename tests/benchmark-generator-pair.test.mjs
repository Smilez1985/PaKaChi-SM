import test from 'node:test';
import assert from 'node:assert/strict';
import {comparePair} from '../scripts/benchmark-generator-pair.mjs';
function glb(json){
 const raw=Buffer.from(JSON.stringify(json)), n=(raw.length+3)&~3;
 const b=Buffer.alloc(20+n,0x20); b.writeUInt32LE(0x46546c67,0); b.writeUInt32LE(2,4); b.writeUInt32LE(b.length,8); b.writeUInt32LE(n,12); b.writeUInt32LE(0x4e4f534a,16); raw.copy(b,20); return b;
}
test('missing evidence stays unknown',()=>{
 const b=glb({asset:{version:'2.0'}}), r=comparePair(b,b);
 assert.equal(r.sharedRig,null); assert.equal(r.primitiveLayout,null); assert.equal(r.hierarchyCompatibility,null); assert.equal(r.seamlessMorphReady,false);
});
test('named joint order is compared',()=>{
 const a=glb({asset:{version:'2.0'},nodes:[{name:'root'},{name:'tail'}],skins:[{joints:[0,1]}]});
 const b=glb({asset:{version:'2.0'},nodes:[{name:'root'},{name:'tail'}],skins:[{joints:[1,0]}]});
 assert.equal(comparePair(a,a).sharedRig,true); assert.equal(comparePair(a,b).sharedRig,false);
});
test('joint hierarchy matches only when ancestor chains match',()=>{
 const base={asset:{version:'2.0'},nodes:[{name:'root',children:[1]},{name:'spine',children:[2]},{name:'tail'}],skins:[{joints:[1,2]}]};
 const changed={asset:{version:'2.0'},nodes:[{name:'root',children:[1,2]},{name:'spine'},{name:'tail'}],skins:[{joints:[1,2]}]};
 assert.equal(comparePair(glb(base),glb(base)).hierarchyCompatibility,true);
 assert.equal(comparePair(glb(base),glb(changed)).sharedRig,true);
 assert.equal(comparePair(glb(base),glb(changed)).hierarchyCompatibility,false);
});
test('invalid multi-parent node graph keeps hierarchy unknown',()=>{
 const malformed={asset:{version:'2.0'},nodes:[{name:'root',children:[2]},{name:'other',children:[2]},{name:'joint'}],skins:[{joints:[2]}]};
 assert.equal(comparePair(glb(malformed),glb(malformed)).hierarchyCompatibility,null);
});
test('invalid input rejects',()=>assert.throws(()=>comparePair(Buffer.alloc(2),Buffer.alloc(2))));

function indexed(values, componentType=5121) {
 const size=({5121:1,5123:2,5125:4})[componentType], data=Buffer.alloc((values.length*size+3)&~3);
 values.forEach((v,i)=>size===1?data.writeUInt8(v,i):size===2?data.writeUInt16LE(v,i*2):data.writeUInt32LE(v,i*4));
 const json={asset:{version:'2.0'},buffers:[{byteLength:data.length}],bufferViews:[{buffer:0,byteLength:values.length*size}],accessors:[{count:4},{bufferView:0,componentType,type:'SCALAR',count:values.length}],meshes:[{primitives:[{attributes:{POSITION:0},indices:1}]}]};
 const raw=Buffer.from(JSON.stringify(json)), n=(raw.length+3)&~3, b=Buffer.alloc(20+n+8+data.length,0x20);
 b.writeUInt32LE(0x46546c67,0);b.writeUInt32LE(2,4);b.writeUInt32LE(b.length,8);b.writeUInt32LE(n,12);b.writeUInt32LE(0x4e4f534a,16);raw.copy(b,20);b.writeUInt32LE(data.length,20+n);b.writeUInt32LE(0x004e4942,24+n);data.copy(b,28+n);return b;
}
test('exact index sequence is independent of integer encoding',()=>{
 assert.equal(comparePair(indexed([0,1,2],5121),indexed([0,1,2],5123)).topologyCompatibility,true);
 assert.equal(comparePair(indexed([0,1,2]),indexed([0,2,1])).topologyCompatibility,false);
 assert.equal(comparePair(indexed([0,1,2]),indexed([0,1,7])).topologyCompatibility,null);
 assert.equal(comparePair(glb({asset:{version:'2.0'}}),indexed([0,1,2])).topologyCompatibility,null);
 assert.deepEqual(comparePair(indexed([0,1,2]),indexed([0,1,2])).vertexCorrespondence,{status:'unknown',compatible:null});
});

function bound(values, options={}) {
 const data=Buffer.alloc(values.length*64);
 values.flat().forEach((v,i)=>data.writeFloatLE(v,i*4));
 const json={asset:{version:'2.0'},nodes:values.map((_,i)=>({name:'joint'+i})),skins:[{joints:values.map((_,i)=>i),...(options.implicit?{}:{inverseBindMatrices:0})}],...(options.implicit?{}:{buffers:[{byteLength:data.length}],bufferViews:[{buffer:0,byteLength:options.truncated?4:data.length}],accessors:[{bufferView:0,componentType:5126,type:'MAT4',count:values.length}]})};
 if(options.implicit)return glb(json);
 const raw=Buffer.from(JSON.stringify(json)), n=(raw.length+3)&~3,b=Buffer.alloc(28+n+data.length,0x20);
 b.writeUInt32LE(0x46546c67,0);b.writeUInt32LE(2,4);b.writeUInt32LE(b.length,8);b.writeUInt32LE(n,12);b.writeUInt32LE(0x4e4f534a,16);raw.copy(b,20);b.writeUInt32LE(data.length,20+n);b.writeUInt32LE(0x004e4942,24+n);data.copy(b,28+n);return b;
}
test('bind matrices compare exact finite values and glTF identity default',()=>{
 const id=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1], moved=[...id];moved[12]=1;
 assert.equal(comparePair(bound([id]),bound([id],{implicit:true})).bindPoseCompatibility,true);
 assert.equal(comparePair(bound([id]),bound([moved])).bindPoseCompatibility,false);
 assert.equal(comparePair(bound([id]),bound([id],{truncated:true})).bindPoseCompatibility,null);
 assert.equal(comparePair(bound([id]),bound([[...id.slice(0,15),NaN]])).bindPoseCompatibility,null);
 assert.equal(comparePair(bound([id]),bound([id,id])).bindPoseCompatibility,null);
});


function positioned(points, indices) {
 const pos=Buffer.alloc(points.length*12); points.flat().forEach((v,i)=>pos.writeFloatLE(v,i*4));
 const idx=Buffer.from(indices), pad=Buffer.alloc((4-idx.length%4)%4), bin=Buffer.concat([pos,idx,pad]);
 const json={asset:{version:'2.0'},buffers:[{byteLength:bin.length}],bufferViews:[{buffer:0,byteOffset:0,byteLength:pos.length},{buffer:0,byteOffset:pos.length,byteLength:idx.length}],accessors:[{bufferView:0,componentType:5126,type:'VEC3',count:points.length},{bufferView:1,componentType:5121,type:'SCALAR',count:indices.length}],meshes:[{primitives:[{attributes:{POSITION:0},indices:1}]}]};
 const raw=Buffer.from(JSON.stringify(json)), n=(raw.length+3)&~3, b=Buffer.alloc(28+n+bin.length,0x20);
 b.writeUInt32LE(0x46546c67,0);b.writeUInt32LE(2,4);b.writeUInt32LE(b.length,8);b.writeUInt32LE(n,12);b.writeUInt32LE(0x4e4f534a,16);raw.copy(b,20);b.writeUInt32LE(bin.length,20+n);b.writeUInt32LE(0x004e4942,24+n);bin.copy(b,28+n);return b;
}
test('vertex correspondence detects exact order and unique positional remapping',()=>{
 const A=[0,0,0],B=[1,0,0],C=[0,1,0];
 const left=positioned([A,B,C],[0,1,2]);
 const same=positioned([A,B,C],[0,1,2]);
 assert.deepEqual(comparePair(left,same).positionComparison,{status:'exact-order',compatible:true});
 const reordered=positioned([B,A,C],[1,0,2]);
 const result=comparePair(left,reordered);
 assert.deepEqual(result.positionComparison,{status:'unique-position-bijection',compatible:true});
 assert.equal(result.topologyCompatibility,false);
 assert.deepEqual(result.vertexCorrespondence,{status:'unknown',compatible:null});
 assert.equal(result.correspondenceTopologyCompatibility,null);
});
test('duplicate seam coordinates are ambiguous, not falsely mapped',()=>{
 const points=[[0,0,0],[1,0,0],[0,0,0]];
 const result=comparePair(positioned(points,[0,1,2]),positioned(points,[0,1,2]));
 assert.deepEqual(result.positionComparison,{status:'exact-order',compatible:true});
 const reordered=comparePair(positioned(points,[0,1,2]),positioned([[1,0,0],[0,0,0],[0,0,0]],[1,0,2]));
 assert.deepEqual(reordered.positionComparison,{status:'ambiguous-duplicate-position',compatible:null});
 assert.deepEqual(reordered.vertexCorrespondence,{status:'unknown',compatible:null});
 assert.equal(reordered.correspondenceTopologyCompatibility,null);
});

function identified(ids, indices, namespace='shared-source-v1') {
 const b=indexed(indices); const n=b.readUInt32LE(12); const j=JSON.parse(b.subarray(20,20+n).toString());
 j.meshes[0].primitives[0].extras={pakachiVertexIdentity:{namespace,ids}};
 const raw=Buffer.from(JSON.stringify(j)), padded=(raw.length+3)&~3, bin=b.subarray(20+n);
 const out=Buffer.alloc(20+padded+bin.length,0x20);
 b.copy(out,0,0,20);out.writeUInt32LE(out.length,8);out.writeUInt32LE(padded,12);raw.copy(out,20);bin.copy(out,20+padded);return out;
}
test('explicit namespaced IDs establish identity independently of coordinates',()=>{
 const a=identified([10,20,30,40],[0,1,2]);
 const b=identified([20,10,30,40],[1,0,2]);
 const r=comparePair(a,b);
 assert.deepEqual(r.vertexCorrespondence,{status:'explicit-id-bijection',compatible:true});
 assert.equal(r.correspondenceTopologyCompatibility,true);
 assert.equal(r.seamlessMorphReady,false);
});
test('different IDs reject, foreign namespace and duplicates remain unknown',()=>{
 const a=identified([10,20,30,40],[0,1,2]);
 assert.deepEqual(comparePair(a,identified([10,20,30,50],[0,1,2])).vertexCorrespondence,{status:'different-id-set',compatible:false});
 assert.equal(comparePair(a,identified([10,20,30,40],[0,1,2],'foreign')).vertexCorrespondence.compatible,null);
 assert.equal(comparePair(a,identified([10,10,30,40],[0,1,2])).vertexCorrespondence.compatible,null);
});
