import test from 'node:test';
import assert from 'node:assert/strict';
import {comparePair} from '../scripts/benchmark-generator-pair.mjs';
function glb(json){
 const raw=Buffer.from(JSON.stringify(json)), n=(raw.length+3)&~3;
 const b=Buffer.alloc(20+n,0x20); b.writeUInt32LE(0x46546c67,0); b.writeUInt32LE(2,4); b.writeUInt32LE(b.length,8); b.writeUInt32LE(n,12); b.writeUInt32LE(0x4e4f534a,16); raw.copy(b,20); return b;
}
test('missing evidence stays unknown',()=>{
 const b=glb({asset:{version:'2.0'}}), r=comparePair(b,b);
 assert.equal(r.sharedRig,null); assert.equal(r.primitiveLayout,null); assert.equal(r.seamlessMorphReady,false);
});
test('named joint order is compared',()=>{
 const a=glb({asset:{version:'2.0'},nodes:[{name:'root'},{name:'tail'}],skins:[{joints:[0,1]}]});
 const b=glb({asset:{version:'2.0'},nodes:[{name:'root'},{name:'tail'}],skins:[{joints:[1,0]}]});
 assert.equal(comparePair(a,a).sharedRig,true); assert.equal(comparePair(a,b).sharedRig,false);
});
test('invalid input rejects',()=>assert.throws(()=>comparePair(Buffer.alloc(2),Buffer.alloc(2))));
