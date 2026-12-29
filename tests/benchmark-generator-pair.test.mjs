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
