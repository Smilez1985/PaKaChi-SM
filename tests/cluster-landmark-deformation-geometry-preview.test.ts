import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { applyValidatedLandmarkGeometryPreview } from '../src/cluster-landmark-deformation-geometry-preview.ts';
import type { LocalDeformationProposal } from '../src/cluster-landmark-local-deformation.ts';
import type { DeformationTopologyReport } from '../src/cluster-landmark-deformation-validation.ts';

const proposal: LocalDeformationProposal = {
  meshId: 'mesh-head', avatarId: 'pakachi', formId: 'animal-form', form: 'animal', poseId: 'neutral',
  sourceAssetSha256: 'a'.repeat(64), sourceImageSha256: 'b'.repeat(64), sourceGeometrySha256: 'c'.repeat(64),
  sourcePositions: [[0,0,0],[1,0,0],[0,1,0]], positions: [[0,0,0],[1,0,0],[0,1,0.1]], displacements: [[0,0,0],[0,0,0],[0,0,0.1]],
  anchorsUsed: 1, anchorsIgnored: 0, affectedVertexCount: 1, maxDisplacement: 0.1,
  configuredMaxDisplacement: 0.25, topologyValidated: false, selfIntersectionChecked: false,
  sourceGeometryMutated: false, exportable: false,
};
const report = (): DeformationTopologyReport => ({
  status: 'safe-for-human-review', meshId: 'mesh-head', avatarId: 'pakachi', formId: 'animal-form',
  form: 'animal', poseId: 'neutral', sourceAssetSha256: 'a'.repeat(64), sourceImageSha256: 'b'.repeat(64), sourceGeometrySha256: 'c'.repeat(64),
  baseline: {} as DeformationTopologyReport['baseline'], proposed: {} as DeformationTopologyReport['proposed'],
  baselineIntersections: {} as DeformationTopologyReport['baselineIntersections'],
  proposedIntersections: {} as DeformationTopologyReport['proposedIntersections'],
  flippedFaceCount: 0, reasons: [], sourceGeometryMutated: false, exportable: false,
});
const mesh = () => {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([0,0,0, 1,0,0, 0,1,0], 3));
  return new THREE.Mesh(geometry, new THREE.MeshBasicMaterial());
};

test('shows a validated deformation on a disposable clone and restores the exact source geometry', () => {
  const target = mesh(), source = target.geometry;
  const handle = applyValidatedLandmarkGeometryPreview(target, 'mesh-head', 'a'.repeat(64), proposal, report());
  assert.notEqual(target.geometry, source);
  assert.ok(Math.abs(target.geometry.getAttribute('position').getZ(2) - 0.1) < 1e-6);
  assert.equal(handle.sourceGeometryMutated, false);
  assert.equal(handle.exportable, false);
  handle.restore();
  assert.equal(target.geometry, source);
  assert.equal(source.getAttribute('position').getZ(2), 0);
  handle.restore();
  source.dispose();
  target.material.dispose();
});

test('rejects stale source geometry, mismatched identity and non-reviewable topology', () => {
  const target = mesh();
  const stale = { ...proposal, sourceAssetSha256: 'c'.repeat(64) };
  assert.throws(() => applyValidatedLandmarkGeometryPreview(target, 'mesh-head', 'a'.repeat(64), stale, report()), /not bound/);
  const wrongGeometry = { ...report(), sourceGeometrySha256: 'd'.repeat(64) };
  assert.throws(() => applyValidatedLandmarkGeometryPreview(target, 'mesh-head', 'a'.repeat(64), proposal, wrongGeometry), /not bound/);
  const unsafe = { ...report(), status: 'inconclusive' as const };
  assert.throws(() => applyValidatedLandmarkGeometryPreview(target, 'mesh-head', 'a'.repeat(64), proposal, unsafe), /not bound/);
  target.geometry.dispose();
  target.material.dispose();
});
