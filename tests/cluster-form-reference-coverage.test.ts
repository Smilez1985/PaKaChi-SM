import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createClusterFormReferenceCoverageReport } from '../src/cluster-form-reference-coverage.ts';
import type { ClusterManifest } from '../src/cluster-architecture.ts';
import type { ImageReferenceDocument } from '../src/image-reference.ts';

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
const input = () => ({
  catalog: {
    schemaVersion: 1 as const, characterId: 'pakachi',
    parts: [{ id: 'body', label: 'Body', parentPartId: null }],
    surfaceLayers: [{ id: 'fur', label: 'Fur', partId: null }],
  },
  animal: { document: imageDocument('animal-form', 'animal-front', 'animal-body', 'c'), identity: { avatarId: 'pakachi-avatar', formId: 'animal-form' }, manifest: manifest('animal', 'animal-body-mesh') },
  humanoid: { document: imageDocument('work-form', 'work-front', 'work-body', 'd'), identity: { avatarId: 'pakachi-avatar', formId: 'work-form' }, manifest: manifest('humanoid', 'work-body-mesh') },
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
