import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateLocalDeformationTopology } from '../src/cluster-landmark-deformation-validation.ts';
import { fingerprintMeshGeometry } from '../src/mesh-geometry-fingerprint.ts';
import type { LocalDeformationProposal } from '../src/cluster-landmark-local-deformation.ts';

const proposal = async (positions: number[][], displacements: number[][], source: number[], max = 0.25): Promise<LocalDeformationProposal> => ({
  meshId: 'mesh-head', avatarId: 'pakachi', formId: 'animal-form', form: 'animal', poseId: 'neutral',
  sourceAssetSha256: 'a'.repeat(64), sourceImageSha256: 'b'.repeat(64), sourceGeometrySha256: await fingerprintMeshGeometry(source),
  sourcePositions: Array.from({length:source.length/3},(_,i)=>[source[i*3]!,source[i*3+1]!,source[i*3+2]!] as [number,number,number]),
  positions: positions as [number, number, number][], displacements: displacements as [number, number, number][],
  anchorsUsed: 1, anchorsIgnored: 0, affectedVertexCount: displacements.filter(d => Math.hypot(...d) > 0).length,
  maxDisplacement: Math.max(0, ...displacements.map(d => Math.hypot(...d))),
  configuredMaxDisplacement: max, topologyValidated: false, selfIntersectionChecked: false,
  sourceGeometryMutated: false, exportable: false,
});

test('allows human review when a deformation preserves clean topology and collision clearance', async () => {
  const source = [0,0,0, 1,0,0, 0,1,0];
  const next = [[0,0,0],[1,0,0],[0,1,0.1]];
  const delta = [[0,0,0],[0,0,0],[0,0,0.1]];
  const report = await validateLocalDeformationTopology(source, null, await proposal(next, delta, source));
  assert.equal(report.status, 'safe-for-human-review');
  assert.deepEqual(report.reasons, []);
  assert.equal(report.proposedIntersections?.checked, true);
  assert.equal(report.exportable, false);
});

test('rejects newly degenerate triangles and face-normal reversals', async () => {
  const source = [0,0,0, 1,0,0, 0,1,0];
  const collapsed = await proposal([[0,0,0],[1,0,0],[2,0,0]], [[0,0,0],[0,0,0],[2,-1,0]], source, 3);
  const report = await validateLocalDeformationTopology(source, null, collapsed);
  assert.equal(report.status, 'rejected');
  assert.ok(report.reasons.includes('proposed-degenerate-or-invalid-geometry'));
  const reversed = await proposal([[0,0,0],[0,1,0],[1,0,0]], [[0,0,0],[-1,1,0],[1,-1,0]], source, 2);
  assert.ok((await validateLocalDeformationTopology(source, null, reversed)).reasons.includes('face-normal-flip'));
});

test('fails closed when the proposal creates a self-intersection', async () => {
  const source = [
    -1,-1,0, 1,-1,0, 0,1,0,
    0,-0.5,2, 0,-0.5,3, 0,0.5,2,
  ];
  const next = [
    [-1,-1,0],[1,-1,0],[0,1,0],
    [0,-0.5,-1],[0,-0.5,1],[0,0.5,1],
  ];
  const delta = next.map((p,i) => [p[0]-source[i*3],p[1]-source[i*3+1],p[2]-source[i*3+2]]);
  const report = await validateLocalDeformationTopology(source, null, await proposal(next, delta, source, 4));
  assert.equal(report.status, 'inconclusive');
  assert.ok(report.reasons.includes('proposed-intersection-or-unresolved-contact'));
  assert.ok((report.proposedIntersections?.intersections ?? 0) > 0);
});

test('rejects malformed or internally inconsistent proposal metadata', async () => {
  const source = [0,0,0, 1,0,0, 0,1,0];
  const bad = await proposal([[0,0,0],[1,0,0],[0,1,0]], [[0,0,0],[0,0,0],[0,0,0]], source);
  bad.positions[2] = [0,1,0.2];
  await assert.rejects(() => validateLocalDeformationTopology(source, null, bad), /do not match/);
  const mismatch = await proposal([[0,0,0],[1,0,0],[0,1,0]], [[0,0,0],[0,0,0],[0,0,0]], source);
  mismatch.maxDisplacement = 2;
  await assert.rejects(() => validateLocalDeformationTopology(source, null, mismatch), /displacement bound/);
});

test('rejects a proposal after source vertex coordinates change despite unchanged asset identity',async()=>{const source=[0,0,0,1,0,0,0,1,0];const p=await proposal([[0,0,0],[1,0,0],[0,1,0]],[[0,0,0],[0,0,0],[0,0,0]],source);await assert.rejects(()=>validateLocalDeformationTopology([0,0,0,1,0,0,0,1.00001,0],null,p),/source geometry fingerprint/);});

test('rejects a modified retained source-vertex snapshot even when the live mesh fingerprint is unchanged',async()=>{
  const source=[0,0,0,1,0,0,0,1,0];
  const p=await proposal([[0,0,0],[1,0,0],[0,1,0]],[[0,0,0],[0,0,0],[0,0,0]],source);
  p.sourcePositions[1]![0]=1.00001;
  await assert.rejects(()=>validateLocalDeformationTopology(source,null,p),/retained source vertex snapshot does not match/);
});
