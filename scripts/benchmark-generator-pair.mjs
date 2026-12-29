import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {inspectGLB} from './benchmark-generator-glb.mjs';

// Conservative embedded-index fingerprint. Unsupported encodings remain unknown.
function indexLayout(bytes) {
  const b = Buffer.from(bytes);
  const json = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString('utf8'));
  const binHeader = 20 + b.readUInt32LE(12);
  const binStart = binHeader + 8;
  const binLength = binHeader + 8 <= b.length && b.readUInt32LE(binHeader + 4) === 0x004e4942 ? b.readUInt32LE(binHeader) : 0;
  const primitives = (json.meshes || []).flatMap(m => m.primitives || []);
  if (!primitives.length) return null;
  const out = [];
  for (const p of primitives) {
    const pos = json.accessors?.[p.attributes?.POSITION];
    const a = json.accessors?.[p.indices], v = json.bufferViews?.[a?.bufferView];
    const size = ({5121:1,5123:2,5125:4})[a?.componentType];
    if (!pos || !Number.isInteger(pos.count) || pos.count < 1 || !a || a.type !== 'SCALAR' || a.sparse || !size || !Number.isInteger(a.count) || a.count < 1 || !v || v.buffer !== 0 || !Number.isInteger(v.byteLength)) return null;
    const vo = v.byteOffset ?? 0, ao = a.byteOffset ?? 0, stride = v.byteStride ?? size;
    if (![vo,ao,stride].every(Number.isSafeInteger) || vo < 0 || ao < 0 || stride < size || stride % size || vo + v.byteLength > binLength || ao + (a.count-1)*stride + size > v.byteLength) return null;
    const values = [];
    for (let i=0;i<a.count;i++) {
      const o=binStart+vo+ao+i*stride;
      const n=size===1?b.readUInt8(o):size===2?b.readUInt16LE(o):b.readUInt32LE(o);
      if (n>=pos.count) return null;
      values.push(n);
    }
    out.push({mode:p.mode ?? 4, vertices:pos.count, indices:values});
  }
  return out;
}

// Read only embedded, tightly packed FLOAT MAT4 inverse bind matrices.
// Exact comparison is evidence of equal encoded matrices, not semantic rig equivalence.
function bindMatrices(bytes) {
  const b = Buffer.from(bytes);
  const json = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString('utf8'));
  const bh = 20 + b.readUInt32LE(12), start = bh + 8;
  const length = start <= b.length && b.readUInt32LE(bh + 4) === 0x004e4942 ? b.readUInt32LE(bh) : 0;
  if (!Array.isArray(json.skins) || !json.skins.length) return null;
  const identity = [1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1];
  const result = [];
  for (const skin of json.skins) {
    if (!Array.isArray(skin.joints) || !skin.joints.length || !skin.joints.every(i => Number.isInteger(i) && i >= 0 && i < (json.nodes?.length ?? 0))) return null;
    if (skin.inverseBindMatrices === undefined) {
      result.push(skin.joints.map(() => [...identity]));
      continue;
    }
    const a = json.accessors?.[skin.inverseBindMatrices], v = json.bufferViews?.[a?.bufferView];
    if (!a || a.componentType !== 5126 || a.type !== 'MAT4' || a.count !== skin.joints.length || a.sparse || !v || v.buffer !== 0 || !Number.isSafeInteger(v.byteLength)) return null;
    const vo = v.byteOffset ?? 0, ao = a.byteOffset ?? 0, stride = v.byteStride ?? 64;
    if (![vo,ao,stride].every(Number.isSafeInteger) || vo < 0 || ao < 0 || stride < 64 || stride % 4 || (vo+ao)%4 || vo+v.byteLength > length || ao+(a.count-1)*stride+64 > v.byteLength) return null;
    const matrices = [];
    for (let i=0;i<a.count;i++) {
      const m = Array.from({length:16},(_,j)=>b.readFloatLE(start+vo+ao+i*stride+j*4));
      if (!m.every(Number.isFinite)) return null;
      matrices.push(m);
    }
    result.push(matrices);
  }
  return result;
}

export function comparePair(left, right) {
  const a = inspectGLB(left), b = inspectGLB(right);
  const known = (x,y) => x !== null && y !== null;
  const eq = (x,y) => known(x,y) ? JSON.stringify(x) === JSON.stringify(y) : null;
  const named = x => x.uniqueSkinJoints > 0 && x.unnamedSkinJoints === 0 && new Set(x.jointNames).size === x.jointNames.length;
  const rig = named(a) && named(b) ? eq(a.jointNames,b.jointNames) : null;
  const meshes = a.primitives.length && b.primitives.length ? eq(a.primitives,b.primitives) : null;
  const hierarchy = named(a) && named(b) ? eq(a.jointHierarchy,b.jointHierarchy) : null;
  const topology = eq(indexLayout(left),indexLayout(right));
  const bindPose = rig === true ? eq(bindMatrices(left),bindMatrices(right)) : null;
  return {schema:'pakachi-generator-pair-v1', left:a.sha256, right:b.sha256,
    sharedRig:rig, primitiveLayout:meshes, hierarchyCompatibility:hierarchy,
    bindPoseCompatibility:bindPose, topologyCompatibility:topology, vertexCorrespondence:null,
    visualReferenceMatch:null, seamlessMorphReady:false};
}
async function main(){
  const [a,b,...rest]=process.argv.slice(2);
  if(!a||!b||rest.length) throw Error('Usage: node scripts/benchmark-generator-pair.mjs <animal.glb> <humanoid.glb>');
  console.log(JSON.stringify(comparePair(await readFile(a),await readFile(b)),null,2));
}
if(process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) main().catch(e=>{console.error(e.message);process.exitCode=1;});
