import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateLocalDeformationTopology } from '../src/cluster-landmark-deformation-validation.ts';
import type { LocalDeformationProposal } from '../src/cluster-landmark-local-deformation.ts';

const proposal = (positions: number[][], displacements: number[][], max = 0.25): LocalDeformationProposal => ({
  meshId: 'mesh-head', avatarId: 'pakachi', formId: 'animal-form', form: 'animal', poseId: 'neutral',
  sourceAssetSha256: 'a'.repeat(64), sourceImageSha256: 'b'.repeat(64),
  positions: positions as [number, number, number][], displacements: displacements as [number, number, number][],
  anchorsUsed: 1, anchorsIgnored: 0, affectedVertexCount: displacements.filter(d => Math.hypot(...d) > 0).length,
  maxDisplacement: Math.max(0, ...displacements.map(d => Math.hypot(...d))),
  configuredMaxDisplacement: max, topologyValidated: false, selfIntersectionChecked: false,
  sourceGeometryMutated: false, exportable: false,
});

test('allows human review when a deformation preserves clean topology and collision clearance', () => {
  const source = [0,0,0, 1,0,0, 0,1,0];
  const next = [[0,0,0],[1,0,0],[0,1,0.1]];
  const delta = [[0,0,0],[0,0,0],[0,0,0.1]];
  const report = validateLocalDeformationTopology(source, null, proposal(next, delta));
  assert.equal(report.status, 'safe-for-human-review');
  assert.deepEqual(report.reasons, []);
  assert.equal(report.proposedIntersections?.checked, true);
  assert.equal(report.exportable, false);
});

test('rejects newly degenerate triangles and face-normal reversals', () => {
  const source = [0,0,0, 1,0,0, 0,1,0];
  const collapsed = proposal([[0,0,0],[1,0,0],[2,0,0]], [[0,0,0],[0,0,0],[2,-1,0]], 3);
  const report = validateLocalDeformationTopology(source, null, collapsed);
  assert.equal(report.status, 'rejected');
  assert.ok(report.reasons.includes('proposed-degenerate-or-invalid-geometry'));
  const reversed = proposal([[0,0,0],[0,1,0],[1,0,0]], [[0,0,0],[-1,1,0],[1,-1,0]], 2);
  assert.ok(validateLocalDeformationTopology(source, null, reversed).reasons.includes('face-normal-flip'));
});

test('fails closed when the proposal creates a self-intersection', () => {
  const source = [
    -1,-1,0, 1,-1,0, 0,1,0,
    0,-0.5,2, 0,-0.5,3, 0,0.5,2,
  ];
  const next = [
    [-1,-1,0],[1,-1,0],[0,1,0],
    [0,-0.5,-1],[0,-0.5,1],[0,0.5,1],
  ];
  const delta = next.map((p,i) => [p[0]-source[i*3],p[1]-source[i*3+1],p[2]-source[i*3+2]]);
  const report = validateLocalDeformationTopology(source, null, proposal(next, delta, 4));
  assert.equal(report.status, 'inconclusive');
  assert.ok(report.reasons.includes('proposed-intersection-or-unresolved-contact'));
  assert.ok((report.proposedIntersections?.intersections ?? 0) > 0);
});

test('rejects malformed or internally inconsistent proposal metadata', () => {
  const source = [0,0,0, 1,0,0, 0,1,0];
  const bad = proposal([[0,0,0],[1,0,0],[0,1,0]], [[0,0,0],[0,0,0],[0,0,0]]);
  bad.positions[2] = [0,1,0.2];
  assert.throws(() => validateLocalDeformationTopology(source, null, bad), /do not match/);
  const mismatch = proposal([[0,0,0],[1,0,0],[0,1,0]], [[0,0,0],[0,0,0],[0,0,0]]);
  mismatch.maxDisplacement = 2;
  assert.throws(() => validateLocalDeformationTopology(source, null, mismatch), /displacement bound/);
});
