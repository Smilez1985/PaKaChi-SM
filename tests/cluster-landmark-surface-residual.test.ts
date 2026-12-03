import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compareTriangulatedLandmarksToReviewedSurface } from '../src/cluster-landmark-surface-residual.ts';
import type { TriangulatedLandmarkSeed } from '../src/cluster-landmark-projection.ts';
import type { StudioLandmarkEvidenceBundle } from '../src/studio-landmark-evidence.ts';

const evidence = (): StudioLandmarkEvidenceBundle => ({
  format: 'pakachi-cluster-landmark-evidence', version: 1,
  sourceAssetSha256: 'a'.repeat(64), sourceImageSha256: 'b'.repeat(64),
  avatarId: 'pakachi', formId: 'animal-form', form: 'animal', formMappingConfirmed: true,
  correspondences: [{
    landmarkId: 'left-eye', viewId: 'front', poseId: 'neutral', meshId: 'mesh-head',
    triangleIndex: 0, barycentric: [0.2, 0.3, 0.5], partId: 'head',
    surfaceLayerId: 'fur', position: [0, 0, 0], radius: 0.2, origin: 'user', policy: 'locked',
  }],
});
const seed = (edit: Partial<TriangulatedLandmarkSeed> = {}): TriangulatedLandmarkSeed => ({
  avatarId: 'pakachi', formId: 'animal-form', poseId: 'neutral', landmarkId: 'left-eye',
  partId: 'head', position: [0.1, 0, 0], radius: 0.15, surfaceLayerId: 'fur',
  viewCount: 3, reprojectionProxyErrorWorld: 0.001, parallaxDegrees: 20, confidence: 0.9,
  ...edit,
});
const input = () => ({
  meshId: 'mesh-head', avatarId: 'pakachi', formId: 'animal-form', form: 'animal' as const,
  poseId: 'neutral', sourceAssetSha256: 'a'.repeat(64), sourceImageSha256: 'b'.repeat(64),
  triangulated: [seed()], evidence: evidence(),
});

test('compares triangulated targets with reviewed barycentric surface points without mutating geometry', () => {
  const report = compareTriangulatedLandmarksToReviewedSurface(input());
  assert.equal(report.matched, 1);
  assert.equal(report.withinRadius, 1);
  assert.equal(report.outsideRadius, 0);
  assert.deepEqual(report.rows[0]!.displacement, [0.1, 0, 0]);
  assert.equal(report.rows[0]!.normalizedDistance, 0.1 / 0.15);
  assert.equal(report.meshMutated, false);
  assert.equal(report.deformationApplied, false);
});

test('reports out-of-radius targets, missing surface picks and unused reviewed picks separately', () => {
  const value = input();
  value.triangulated = [
    seed({ position: [1, 0, 0] }),
    seed({ landmarkId: 'right-eye', position: [0.5, 0.2, 0] }),
  ];
  value.evidence.correspondences.push({ ...value.evidence.correspondences[0]!, landmarkId: 'unused-brow' });
  const report = compareTriangulatedLandmarksToReviewedSurface(value);
  assert.equal(report.outsideRadius, 1);
  assert.equal(report.missingSurfacePick, 1);
  assert.equal(report.surfacePicksWithoutTriangulation, 1);
});

test('rejects mismatched source hashes, pose, anatomy and malformed evidence', () => {
  const wrongHash = input(); wrongHash.sourceImageSha256 = 'c'.repeat(64);
  assert.throws(() => compareTriangulatedLandmarksToReviewedSurface(wrongHash), /does not match/);
  const wrongPose = input(); wrongPose.triangulated = [seed({ poseId: 'work' })];
  assert.throws(() => compareTriangulatedLandmarksToReviewedSurface(wrongPose), /mismatched triangulated/);
  const wrongPart = input(); wrongPart.triangulated = [seed({ partId: 'tail' })];
  assert.throws(() => compareTriangulatedLandmarksToReviewedSurface(wrongPart), /disagree on anatomy/);
  const invalid = input(); invalid.triangulated = [seed({ position: [NaN, 0, 0] })];
  assert.throws(() => compareTriangulatedLandmarksToReviewedSurface(invalid), /position/);
});

test('isolates other meshes and poses in the reviewed evidence bundle', () => {
  const value = input();
  value.evidence.correspondences.push(
    { ...value.evidence.correspondences[0]!, landmarkId: 'other-mesh', meshId: 'mesh-tail' },
    { ...value.evidence.correspondences[0]!, landmarkId: 'other-pose', poseId: 'work' },
  );
  const report = compareTriangulatedLandmarksToReviewedSurface(value);
  assert.equal(report.matched, 1);
  assert.equal(report.surfacePicksWithoutTriangulation, 0);
});
