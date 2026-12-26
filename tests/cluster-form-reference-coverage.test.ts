import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createClusterFormReferenceCoverageReport } from '../src/cluster-form-reference-coverage.ts';
import type { ClusterFormReferenceCoverageInput } from '../src/cluster-form-reference-coverage.ts';
import type { ClusterManifest } from '../src/cluster-architecture.ts';
import type { ImageReferenceDocument } from '../src/image-reference.ts';
import type { StudioLandmarkEvidenceBundle } from '../src/studio-landmark-evidence.ts';

function manifest(form: 'animal' | 'humanoid', meshId: string): ClusterManifest {
  return {
    schemaVersion: 1, form, sourceAssetSha256: (form === 'animal' ? 'a' : 'b').repeat(64),
    algorithmId: 'test', algorithmVersion: '1.0.0', generatedAt: '2026-12-02T00:00:00.000Z',
    revision: 0,
    parts: [{ id: 'body', name: 'Body', parentPartId: null, orderKey: [1], rigBoneIds: [] }],
    layers: [{ id: 'fur', name: 'Fur', partId: null, orderKey: [1] }],
    meshes: [{ id: meshId, sourceMeshIndex: 0, sourceMeshName: 'Body', primitiveIndex: 0, vertexCount: 3, triangleCount: 1 }],
    assignments: [{ meshId, triangleIndex: 0, partId: 'body', surfaceLayerId: 'fur', origin: 'user', policy: 'locked', confidence: 1, reason: 'reviewed' }],
    overrides: [],
  };
}
function imageDocument(formId: string, viewId: string, regionId: string, hash: string): ImageReferenceDocument {
  return {
    format: 'pakachi-image-reference', version: 1,
    source: { sha256: hash.repeat(64), width: 200, height: 100 },
    regions: [{ id: regionId, label: 'Body crop', kind: 'view', status: 'confirmed', geometry: { type: 'rectangle', x: 10, y: 10, width: 80, height: 80 } }],
    views: [{ id: viewId, label: 'Front', regionIds: [regionId] }],
    forms: [{ id: formId, label: formId, viewIds: [viewId] }],
    avatars: [{ id: 'pakachi-avatar', label: 'PaKaChi', formIds: [formId] }],
    landmarks: [{ id: 'body-center-' + formId, regionId, partId: 'body', surfaceLayerId: 'fur', poseId: 'neutral', x: 50, y: 50, radiusPx: 20 }],
  };
}
const input = (): ClusterFormReferenceCoverageInput => ({
  catalog: {
    schemaVersion: 1 as const, characterId: 'pakachi',
    parts: [{ id: 'body', label: 'Body', parentPartId: null }],
    surfaceLayers: [{ id: 'fur', label: 'Fur', partId: null }],
  },
  animal: { document: imageDocument('animal-form', 'animal-front', 'animal-body', 'c'), identity: { avatarId: 'pakachi-avatar', formId: 'animal-form' }, manifest: manifest('animal', 'animal-body-mesh') },
  humanoid: { document: imageDocument('work-form', 'work-front', 'work-body', 'd'), identity: { avatarId: 'pakachi-avatar', formId: 'work-form' }, manifest: manifest('humanoid', 'work-body-mesh') },
});
const sidecar = (form: 'animal' | 'humanoid', formId: string, imageHash: string, assetHash: string, meshId: string): StudioLandmarkEvidenceBundle => ({
  format: 'pakachi-cluster-landmark-evidence', version: 1,
  sourceAssetSha256: assetHash.repeat(64), sourceImageSha256: imageHash.repeat(64),
  avatarId: 'pakachi-avatar', formId, form, formMappingConfirmed: true,
  correspondences: [{
    landmarkId: 'body-center-' + formId, viewId: form === 'animal' ? 'animal-front' : 'work-front',
    poseId: 'neutral', meshId, triangleIndex: 0, barycentric: [0.2,0.3,0.5],
    partId: 'body', surfaceLayerId: 'fur', position: [0.3,0.5,0],
    radius: 0.1, origin: 'user', policy: 'locked',
  }],
});

test('joins confirmed per-form 2D reference landmarks with semantic topology without pairing geometry', () => {
  const report = createClusterFormReferenceCoverageReport(input());
  assert.equal(report.characterId, 'pakachi');
  assert.equal(report.animal.referenceLandmarks, 1);
  assert.equal(report.humanoid.referenceRegions, 1);
  assert.equal(report.animal.parts[0]!.status, 'reference-and-mesh');
  assert.deepEqual(report.animal.parts[0]!.referenceRegionIds, ['animal-body']);
  assert.deepEqual(report.humanoid.parts[0]!.meshIds, ['work-body-mesh']);
  assert.equal(report.animal.surfaceLayers[0]!.status, 'reference-and-mesh');
  assert.equal(report.automaticCorrespondenceCreated, false);
  assert.equal(report.geometryCompared, false);
  assert.equal(report.animal.landmarkCorrespondence.sidecarProvided, false);
  assert.equal(report.animal.landmarkCorrespondence.referenceLandmarksWithoutReview, 1);
});

test('counts only source-bound, manually reviewed landmark-to-triangle sidecar evidence', () => {
  const value = input();
  value.animal.landmarkEvidence = sidecar('animal','animal-form','c','a','animal-body-mesh');
  value.humanoid.landmarkEvidence = sidecar('humanoid','work-form','d','b','work-body-mesh');
  const report = createClusterFormReferenceCoverageReport(value);
  assert.equal(report.animal.landmarkCorrespondence.reviewedLandmarks, 1);
  assert.equal(report.animal.landmarkCorrespondence.referenceLandmarksWithoutReview, 0);
  assert.equal(report.animal.landmarkCorrespondence.reviewedTriangles, 1);
  assert.equal(report.animal.parts[0]!.reviewedLandmarkCount, 1);
  assert.equal(report.animal.parts[0]!.reviewedTriangleCount, 1);
  assert.equal(report.animal.surfaceLayers[0]!.reviewedLandmarkCount, 1);
  assert.equal(report.humanoid.parts[0]!.reviewedLandmarkCount, 1);
  assert.deepEqual(report.humanoid.landmarkCorrespondence.landmarkIds, ['body-center-work-form']);
});

test('rejects stale provenance, unknown triangles and mismatched reference landmark metadata', () => {
  const stale = input();
  stale.animal.landmarkEvidence = sidecar('animal','animal-form','c','z','animal-body-mesh');
  assert.throws(() => createClusterFormReferenceCoverageReport(stale), /sidecar provenance/);
  const wrongTriangle = input();
  wrongTriangle.animal.landmarkEvidence = sidecar('animal','animal-form','c','a','animal-body-mesh');
  wrongTriangle.animal.landmarkEvidence.correspondences[0]!.triangleIndex = 1;
  assert.throws(() => createClusterFormReferenceCoverageReport(wrongTriangle), /invalid mesh geometry coordinates/);
  const wrongLandmark = input();
  wrongLandmark.animal.landmarkEvidence = sidecar('animal','animal-form','c','a','animal-body-mesh');
  wrongLandmark.animal.landmarkEvidence.correspondences[0]!.poseId = 'other-pose';
  assert.throws(() => createClusterFormReferenceCoverageReport(wrongLandmark), /does not match/);
});

test('keeps absent and unconfirmed reference evidence distinct from existing mesh assignments', () => {
  const value = input();
  value.humanoid.document.landmarks = [];
  value.animal.document.regions[0]!.status = 'suggested';
  const report = createClusterFormReferenceCoverageReport(value);
  assert.equal(report.animal.parts[0]!.status, 'mesh-only');
  assert.equal(report.humanoid.parts[0]!.status, 'mesh-only');
  assert.equal(report.animal.referenceLandmarks, 0);
});

test('rejects mismatched avatar/form slots and malformed source documents', () => {
  const wrongAvatar = input();
  wrongAvatar.humanoid.identity.avatarId = 'other-avatar';
  assert.throws(() => createClusterFormReferenceCoverageReport(wrongAvatar), /same explicitly selected reference avatar/);
  const wrongForm = input();
  wrongForm.animal.manifest.form = 'humanoid';
  assert.throws(() => createClusterFormReferenceCoverageReport(wrongForm), /Expected a animal/);
  const invalid = input();
  invalid.animal.document.source.sha256 = 'bad';
  assert.throws(() => createClusterFormReferenceCoverageReport(invalid), /Invalid animal image reference/);
});
