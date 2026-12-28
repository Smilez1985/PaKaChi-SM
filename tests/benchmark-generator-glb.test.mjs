import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {inspectGLB} from '../scripts/benchmark-generator-glb.mjs';

function chunk(type, data) {
  const size = Math.ceil(data.length / 4) * 4;
  const header = Buffer.alloc(8);
  header.writeUInt32LE(size);
  header.writeUInt32LE(type, 4);
  return Buffer.concat([header, data, Buffer.alloc(size - data.length, type === 0x4e4f534a ? 32 : 0)]);
}
function glb(parts) {
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(12 + parts.reduce((n, p) => n + p.length, 0), 8);
  return Buffer.concat([header, ...parts]);
}
const json = value => chunk(0x4e4f534a, Buffer.from(JSON.stringify(value)));
const bin = value => chunk(0x004e4942, Buffer.from(value));

test('fingerprints candidate without inferring visual or morph compatibility', () => {
  const bytes = glb([json({
    asset:{version:'2.0'}, nodes:[{name:'Root'},{}],
    skins:[{joints:[0,1]},{joints:[0]}],
    accessors:[{count:12},{count:18}],
    meshes:[{primitives:[{attributes:{POSITION:0},indices:1,targets:[{}]}]}],
    materials:[{}], textures:[{}], images:[{}], animations:[{}]
  }),bin([1,2,3,4])]);
  const result = inspectGLB(bytes);
  assert.equal(result.sha256, createHash('sha256').update(bytes).digest('hex'));
  assert.equal(result.bytes, bytes.length);
  assert.equal(result.uniqueSkinJoints, 2);
  assert.deepEqual(result.jointNames, ['Root',null]);
  assert.equal(result.unnamedSkinJoints, 1);
  assert.deepEqual(result.primitives,[{positions:12,indices:18,mode:4,morphTargets:1}]);
  assert.equal(result.binaryChunks,1);
  assert.equal(result.animations,1);
});
test('accepts minimal JSON-only glTF and nonindexed primitives', () => {
  const result=inspectGLB(glb([json({asset:{version:'2.0'},meshes:[{primitives:[{attributes:{}}]}]})]));
  assert.deepEqual(result.primitives,[{positions:null,indices:null,mode:4,morphTargets:0}]);
  assert.equal(result.uniqueSkinJoints,0);
  assert.equal(result.binaryChunks,0);
});
test('rejects malformed headers and chunk boundaries', () => {
  const valid=glb([json({asset:{version:'2.0'}})]);
  assert.throws(()=>inspectGLB(Buffer.alloc(10)),/header/);
  const wrong=Buffer.from(valid);wrong.writeUInt32LE(1,4);
  assert.throws(()=>inspectGLB(wrong),/header/);
  assert.throws(()=>inspectGLB(valid.subarray(0,-1)),/header/);
  const broken=Buffer.from(valid);broken.writeUInt32LE(0xfffffffc,12);
  assert.throws(()=>inspectGLB(broken),/chunk length/);
  const tail=Buffer.concat([valid,Buffer.alloc(4)]);tail.writeUInt32LE(tail.length,8);
  assert.throws(()=>inspectGLB(tail),/Truncated chunk header/);
});
test('rejects wrong chunk order, duplicate JSON and incompatible asset version', () => {
  const j=json({asset:{version:'2.0'}});
  assert.throws(()=>inspectGLB(glb([bin([0,0,0,0]),j])),/JSON must be first/);
  assert.throws(()=>inspectGLB(glb([j,j])),/Duplicate JSON/);
  assert.throws(()=>inspectGLB(glb([json({asset:{version:'1.0'}})])),/glTF 2.0/);
  assert.throws(()=>inspectGLB(glb([j,bin([0,0,0,0]),bin([0,0,0,0])])),/glTF 2.0/);
});
