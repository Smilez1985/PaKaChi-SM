import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {inspectGLB} from './benchmark-generator-glb.mjs';

export function comparePair(left, right) {
  const a = inspectGLB(left), b = inspectGLB(right);
  const known = (x,y) => x !== null && y !== null;
  const eq = (x,y) => known(x,y) ? JSON.stringify(x) === JSON.stringify(y) : null;
  const named = x => x.uniqueSkinJoints > 0 && x.unnamedSkinJoints === 0 && new Set(x.jointNames).size === x.jointNames.length;
  const rig = named(a) && named(b) ? eq(a.jointNames,b.jointNames) : null;
  const meshes = a.primitives.length && b.primitives.length ? eq(a.primitives,b.primitives) : null;
  const hierarchy = named(a) && named(b) ? eq(a.jointHierarchy,b.jointHierarchy) : null;
  return {schema:'pakachi-generator-pair-v1', left:a.sha256, right:b.sha256,
    sharedRig:rig, primitiveLayout:meshes, hierarchyCompatibility:hierarchy,
    bindPoseCompatibility:null, topologyCompatibility:null, vertexCorrespondence:null,
    visualReferenceMatch:null, seamlessMorphReady:false};
}
async function main(){
  const [a,b,...rest]=process.argv.slice(2);
  if(!a||!b||rest.length) throw Error('Usage: node scripts/benchmark-generator-pair.mjs <animal.glb> <humanoid.glb>');
  console.log(JSON.stringify(comparePair(await readFile(a),await readFile(b)),null,2));
}
if(process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) main().catch(e=>{console.error(e.message);process.exitCode=1;});
