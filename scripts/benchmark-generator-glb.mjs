/** Read-only structural fingerprint of candidate GLBs; no visual acceptance is implied. */
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';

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

  // Build a parent index from the glTF node graph. Invalid/multiple parents or
  // cycles make hierarchy evidence unknown rather than producing a false match.
  const parents = new Map();
  let hierarchyValid = true;
  nodes.forEach((node, parent) => {
    for (const child of node.children || []) {
      if (!Number.isInteger(child) || child < 0 || child >= nodes.length || parents.has(child)) hierarchyValid = false;
      else parents.set(child, parent);
    }
  });
  const jointHierarchy = hierarchyValid && joints.every(i => Number.isInteger(i) && i >= 0 && i < nodes.length && typeof nodes[i]?.name === 'string' && nodes[i].name.length)
    ? joints.map(index => {
      const ancestors = [], seen = new Set([index]);
      let parent = parents.get(index);
      while (parent !== undefined) {
        if (seen.has(parent)) { hierarchyValid = false; break; }
        seen.add(parent);
        ancestors.unshift(nodes[parent]?.name ?? null);
        parent = parents.get(parent);
      }
      return {joint: nodes[index].name, ancestors};
    })
    : null;

  return {
    sha256: createHash('sha256').update(b).digest('hex'),
    bytes: b.length, chunks, binaryChunks: binary,
    meshes: meshes.length, primitives: counts,
    nodes: nodes.length, skins: list('skins').length, uniqueSkinJoints: joints.length,
    jointNames: names, unnamedSkinJoints: names.filter(n => n === null).length,
    jointHierarchy: hierarchyValid ? jointHierarchy : null,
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
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
}
