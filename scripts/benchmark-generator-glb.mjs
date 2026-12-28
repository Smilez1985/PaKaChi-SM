/** Read-only structural fingerprint of candidate GLBs; no visual acceptance is implied. */
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';

export function inspectGLB(bytes) {
  const b = Buffer.from(bytes);
  if (b.length < 20 || b.readUInt32LE(0) !== 0x46546c67 || b.readUInt32LE(4) !== 2 || b.readUInt32LE(8) !== b.length) throw Error('Invalid GLB header');
  let offset = 12, json, binary = 0, chunks = 0;
  while (offset < b.length) {
    if (offset + 8 > b.length) throw Error('Truncated chunk header');
    const size = b.readUInt32LE(offset), type = b.readUInt32LE(offset + 4);
    offset += 8;
    if (size % 4 || offset + size > b.length) throw Error('Invalid chunk length');
    if (chunks === 0 && type !== 0x4e4f534a) throw Error('JSON must be first');
    if (type === 0x4e4f534a) {
      if (json) throw Error('Duplicate JSON chunk');
      json = JSON.parse(b.subarray(offset, offset + size).toString('utf8'));
    } else if (type === 0x004e4942) binary++;
    offset += size; chunks++;
  }
  if (!json || json.asset?.version !== '2.0' || binary > 1) throw Error('Invalid glTF 2.0 payload');
  const list = key => Array.isArray(json[key]) ? json[key] : [];
  const nodes = list('nodes'), meshes = list('meshes'), accessors = list('accessors');
  const joints = [...new Set(list('skins').flatMap(s => s.joints || []))];
  const names = joints.map(i => nodes[i]?.name ?? null);
  const primitives = meshes.flatMap(m => m.primitives || []);
  const counts = primitives.map(p => ({
    positions: accessors[p.attributes?.POSITION]?.count ?? null,
    indices: accessors[p.indices]?.count ?? null,
    mode: p.mode ?? 4,
    morphTargets: p.targets?.length ?? 0
  }));
  return {
    sha256: createHash('sha256').update(b).digest('hex'),
    bytes: b.length, chunks, binaryChunks: binary,
    meshes: meshes.length, primitives: counts,
    nodes: nodes.length, skins: list('skins').length, uniqueSkinJoints: joints.length,
    jointNames: names, unnamedSkinJoints: names.filter(n => n === null).length,
    materials: list('materials').length, textures: list('textures').length,
    images: list('images').length, animations: list('animations').length
  };
}

async function main() {
  const paths = process.argv.slice(2);
  if (!paths.length) throw Error('Usage: node scripts/benchmark-generator-glb.mjs <candidate.glb> [...]');
  const artifacts = [];
  for (const path of paths) artifacts.push({path, ...inspectGLB(await readFile(path))});
  console.log(JSON.stringify({schema: 'pakachi-generator-glb-fingerprint-v1', visualReferenceScore: null, morphCompatibility: 'not measured', artifacts}, null, 2));
}
if (process.argv[1] && resolve(process.argv[1]) === resolve(new URL(import.meta.url).pathname)) {
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
}
