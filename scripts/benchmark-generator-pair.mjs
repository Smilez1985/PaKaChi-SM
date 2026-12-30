import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {refreshPaKaChiHardware} from './hardware/refresh-inventory.mjs';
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


// Read POSITION data only for embedded FLOAT/VEC3 accessors. A position-based
// bijection is accepted only when every coordinate is unique on both meshes;
// coincident seam vertices are ambiguous and therefore remain unknown.
function vertexPositions(bytes) {
  const b = Buffer.from(bytes);
  const json = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString('utf8'));
  const bh = 20 + b.readUInt32LE(12), start = bh + 8;
  const length = start <= b.length && b.readUInt32LE(bh + 4) === 0x004e4942 ? b.readUInt32LE(bh) : 0;
  const out = [];
  for (const mesh of json.meshes || []) for (const primitive of mesh.primitives || []) {
    const a = json.accessors?.[primitive.attributes?.POSITION], v = json.bufferViews?.[a?.bufferView];
    if (!a || a.componentType !== 5126 || a.type !== 'VEC3' || a.sparse || !Number.isSafeInteger(a.count) || a.count < 1 || !v || v.buffer !== 0 || !Number.isSafeInteger(v.byteLength)) return null;
    const vo=v.byteOffset??0, ao=a.byteOffset??0, stride=v.byteStride??12;
    if (![vo,ao,stride].every(Number.isSafeInteger) || vo<0 || ao<0 || stride<12 || stride%4 || (vo+ao)%4 || vo+v.byteLength>length || ao+(a.count-1)*stride+12>v.byteLength) return null;
    const points=[];
    for(let i=0;i<a.count;i++){
      const p=[0,1,2].map(j=>b.readFloatLE(start+vo+ao+i*stride+j*4));
      if(!p.every(Number.isFinite)) return null;
      points.push(p);
    }
    out.push(points);
  }
  return out.length ? out : null;
}
function compareVertexCorrespondence(left, right) {
  const a=vertexPositions(left), b=vertexPositions(right);
  if(!a || !b || a.length!==b.length) return {result:null, map:null, status:'unknown'};
  const maps=[];
  let exact=true, remapped=false;
  for(let primitive=0;primitive<a.length;primitive++){
    const ap=a[primitive], bp=b[primitive];
    if(ap.length!==bp.length) return {result:false,map:null,status:'different-vertex-count'};
    if(ap.every((p,i)=>p.every((v,j)=>v===bp[i][j]))){maps.push(ap.map((_,i)=>i));continue;}
    exact=false;
    const key=p=>p.map(v=>Object.is(v,-0)?'0':String(v)).join(',');
    const bm=new Map();
    for(let i=0;i<bp.length;i++){const k=key(bp[i]);if(bm.has(k))return {result:null,map:null,status:'ambiguous-duplicate-position'};bm.set(k,i);}
    const seen=new Set();
    const map=[];
    for(const p of ap){const k=key(p);if(!bm.has(k))return {result:false,map:null,status:'different-position-set'};const i=bm.get(k);if(seen.has(i))return {result:null,map:null,status:'ambiguous-duplicate-position'};seen.add(i);map.push(i);}
    if(seen.size!==bp.length)return {result:false,map:null,status:'different-position-set'};
    maps.push(map);remapped=true;
  }
  return {result:true,map:maps,status:exact?'exact-order':remapped?'unique-position-bijection':'exact-order'};
}
// Explicit producer-attested vertex IDs; never infer identity from coordinates.
// IDs are scoped by a stable namespace per primitive and must be unique.
function vertexIds(bytes) {
  const b=Buffer.from(bytes);
  const j=JSON.parse(b.subarray(20,20+b.readUInt32LE(12)).toString('utf8'));
  const out=[];
  for(const mesh of j.meshes||[]) for(const p of mesh.primitives||[]) {
    const e=p.extras?.pakachiVertexIdentity, pos=j.accessors?.[p.attributes?.POSITION];
    if(!e || typeof e.namespace!=='string' || !e.namespace.trim() ||
       !Array.isArray(e.ids) || !pos || e.ids.length!==pos.count || !e.ids.length ||
       !e.ids.every(Number.isSafeInteger) || new Set(e.ids).size!==e.ids.length) return null;
    out.push(e);
  }
  return out.length ? out : null;
}
function compareVertexIds(left,right) {
  const a=vertexIds(left), b=vertexIds(right);
  if(!a || !b || a.length!==b.length) return {status:'unknown',compatible:null,map:null};
  const map=[];
  for(let i=0;i<a.length;i++) {
    if(a[i].namespace!==b[i].namespace) return {status:'unknown',compatible:null,map:null};
    const rightIds=new Map(b[i].ids.map((id,n)=>[id,n]));
    if(a[i].ids.length!==b[i].ids.length || a[i].ids.some(id=>!rightIds.has(id)))
      return {status:'different-id-set',compatible:false,map:null};
    map.push(a[i].ids.map(id=>rightIds.get(id)));
  }
  return {status:'explicit-id-bijection',compatible:true,map};
}
function remapIndexLayout(layout, map) {
  if(!layout || !map) return null;
  return layout.map((p,primitive)=>({mode:p.mode,vertices:p.vertices,indices:p.indices.map(i=>map[primitive]?.[i])}));
}

export function comparePair(left, right, benchmarkEnvironment=null) {
  const a = inspectGLB(left), b = inspectGLB(right);
  const known = (x,y) => x !== null && y !== null;
  const eq = (x,y) => known(x,y) ? JSON.stringify(x) === JSON.stringify(y) : null;
  const named = x => x.uniqueSkinJoints > 0 && x.unnamedSkinJoints === 0 && new Set(x.jointNames).size === x.jointNames.length;
  const rig = named(a) && named(b) ? eq(a.jointNames,b.jointNames) : null;
  const meshes = a.primitives.length && b.primitives.length ? eq(a.primitives,b.primitives) : null;
  const hierarchy = named(a) && named(b) ? eq(a.jointHierarchy,b.jointHierarchy) : null;
  const leftIndices=indexLayout(left), rightIndices=indexLayout(right);
  const topology = eq(leftIndices,rightIndices);
  const correspondence=compareVertexCorrespondence(left,right);
  // Coordinate matches are geometric evidence only. They do not establish persistent
  // vertex identity across independently generated or differently posed forms.
  const identity = compareVertexIds(left,right);
  const mappedTopology = identity.compatible === true
    ? eq(remapIndexLayout(leftIndices,identity.map),rightIndices) : null;
  const bindPose = rig === true ? eq(bindMatrices(left),bindMatrices(right)) : null;
  return {schema:'pakachi-generator-pair-v1', benchmarkEnvironment, left:a.sha256, right:b.sha256,
    sharedRig:rig, primitiveLayout:meshes, hierarchyCompatibility:hierarchy,
    bindPoseCompatibility:bindPose, topologyCompatibility:topology,
    positionComparison:{status:correspondence.status, compatible:correspondence.result},
    vertexCorrespondence:{status:identity.status, compatible:identity.compatible},
    correspondenceTopologyCompatibility:mappedTopology,
    visualReferenceMatch:null, seamlessMorphReady:false};
}
async function main(){
  const [a,b,...rest]=process.argv.slice(2);
  if(!a||!b||rest.length) throw Error('Usage: node scripts/benchmark-generator-pair.mjs <animal.glb> <humanoid.glb>');
  let environment=null;try{const inv=await refreshPaKaChiHardware();environment={hardwareFingerprint:inv.hardwareFingerprint,capabilityFingerprint:inv.capabilityFingerprint};}catch{/* benchmark remains usable without inventory */}
  console.log(JSON.stringify(comparePair(await readFile(a),await readFile(b),environment),null,2));
}
if(process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) main().catch(e=>{console.error(e.message);process.exitCode=1;});
