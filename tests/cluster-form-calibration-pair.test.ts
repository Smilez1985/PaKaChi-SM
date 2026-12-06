import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createClusterFormCalibrationPairReport } from '../src/cluster-form-calibration-pair.ts';
import type { ImageReferenceDocument } from '../src/image-reference.ts';

function side(targetForm: 'animal' | 'humanoid', calibrated = true) {
  const formId = targetForm === 'animal' ? 'animal-form' : 'humanoid-form';
  const hash = (targetForm === 'animal' ? 'a' : 'b').repeat(64);
  const document: ImageReferenceDocument = {
    format: 'pakachi-image-reference', version: 1,
    source: { sha256: hash, width: 1000, height: 500 },
    regions: [
      { id: 'front-region', label: 'Front', kind: 'view', status: 'confirmed', geometry: { type: 'rectangle', x: 0, y: 0, width: 400, height: 500 } },
      { id: 'side-region', label: 'Side', kind: 'view', status: 'confirmed', geometry: { type: 'rectangle', x: 500, y: 0, width: 400, height: 500 } },
    ],
    views: [
      { id: 'front', label: 'Front', regionIds: ['front-region'] },
      { id: 'side', label: 'Side', regionIds: ['side-region'] },
    ],
    forms: [{ id: formId, label: targetForm, viewIds: ['front', 'side'] }],
    avatars: [{ id: 'pakachi', label: 'PaKaChi', formIds: [formId] }],
    landmarks: [
      { id: 'eye-front', correspondenceId: 'eye', regionId: 'front-region', partId: 'head', poseId: 'neutral', x: 200, y: 100, radiusPx: 8 },
      { id: 'eye-side', correspondenceId: 'eye', regionId: 'side-region', partId: 'head', poseId: 'neutral', x: 600, y: 100, radiusPx: 8 },
    ],
    cameraCalibrations: calibrated ? [
      { id: 'front-cal', sourceImageSha256: hash, avatarId: 'pakachi', formId, poseId: 'neutral', viewId: 'front', fx: 1, fy: 1, cx: .5, cy: .5, cameraToWorld: [1,0,0,0,0,1,0,0,0,0,1,0,-1,0,0,1] },
      { id: 'side-cal', sourceImageSha256: hash, avatarId: 'pakachi', formId, poseId: 'neutral', viewId: 'side', fx: .5, fy: 1, cx: .8, cy: .5, cameraToWorld: [1,0,0,0,0,1,0,0,0,0,1,0,1,0,0,1] },
    ] : [],
  };
  return {
    document,
    identity: { avatarId: 'pakachi', formId, poseId: 'neutral', targetForm },
  };
}

test('reports both canonical form calibration qualities and aggregate counts atomically', () => {
  const report = createClusterFormCalibrationPairReport({
    animal: side('animal'),
    humanoid: side('humanoid', false),
  });
  assert.equal(report.policy, 'read-only');
  assert.equal(report.automaticCalibrationApplied, false);
  assert.equal(report.triangulatedPositionsExported, false);
  assert.equal(report.animal.formId, 'animal-form');
  assert.equal(report.humanoid.formId, 'humanoid-form');
  assert.equal(report.animal.readyCount, 1);
  assert.equal(report.humanoid.missingObservationCount, 1);
  assert.deepEqual(report.totals, {
    landmarks: 2, ready: 1, rejected: 0, missingObservations: 1,
  });
});

test('rejects swapped canonical slots and cross-avatar form pairs', () => {
  const animal = side('animal');
  const humanoid = side('humanoid');
  assert.throws(() => createClusterFormCalibrationPairReport({
    animal: { ...animal, identity: { ...animal.identity, targetForm: 'humanoid' } },
    humanoid,
  }), /matching slots/);
  assert.throws(() => createClusterFormCalibrationPairReport({
    animal,
    humanoid: { ...humanoid, identity: { ...humanoid.identity, avatarId: 'other-avatar' } },
  }), /same explicitly selected reference avatar/);
});

test('does not return a one-sided report when either source document is invalid', () => {
  const animal = side('animal');
  const humanoid = side('humanoid');
  humanoid.document.source.sha256 = 'invalid';
  assert.throws(() => createClusterFormCalibrationPairReport({ animal, humanoid }), /valid immutable image-reference document/);
});
