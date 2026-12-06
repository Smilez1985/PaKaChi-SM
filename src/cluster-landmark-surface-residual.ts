import type { TriangulatedLandmarkSeed } from './cluster-landmark-projection.ts';
import type { StudioLandmarkEvidenceBundle } from './studio-landmark-evidence.ts';

export type LandmarkSurfaceResidualStatus = 'within-radius' | 'outside-radius' | 'missing-surface-pick';

export interface LandmarkSurfaceResidualRow {
  landmarkId: string;
  partId: string;
  surfaceLayerId: string | null;
  triangulatedPosition: readonly [number, number, number];
  reviewedSurfacePosition: readonly [number, number, number] | null;
  displacement: readonly [number, number, number] | null;
  distance: number | null;
  toleranceRadius: number | null;
  normalizedDistance: number | null;
  confidence: number;
  status: LandmarkSurfaceResidualStatus;
}

export interface LandmarkSurfaceResidualInput {
  meshId: string;
  avatarId: string;
  formId: string;
  form: 'animal' | 'humanoid';
  poseId: string;
  sourceAssetSha256: string;
  sourceImageSha256: string;
  triangulated: readonly TriangulatedLandmarkSeed[];
  evidence: StudioLandmarkEvidenceBundle;
}

export interface LandmarkSurfaceResidualReport {
  meshId: string;
  avatarId: string;
  formId: string;
  sourceAssetSha256: string;
  sourceImageSha256: string;
  form: 'animal' | 'humanoid';
  poseId: string;
  rows: LandmarkSurfaceResidualRow[];
  matched: number;
  withinRadius: number;
  outsideRadius: number;
  missingSurfacePick: number;
  surfacePicksWithoutTriangulation: number;
  pointResidualsCompared: true;
  meshMutated: false;
  deformationApplied: false;
}

const HASH = /^[a-f0-9]{64}$/;
const ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;

function point(value: readonly number[], label: string): [number, number, number] {
  if (!Array.isArray(value) || value.length !== 3 || !value.every(Number.isFinite)) {
    throw new Error('Invalid ' + label + ' position.');
  }
  return [value[0]!, value[1]!, value[2]!];
}

/**
 * Compares calibrated multi-view 3D landmark targets with explicitly reviewed
 * barycentric surface picks. Both positions must be in the exact mesh-local
 * frame. This is a point-residual diagnostic only: it never deforms a mesh.
 */
export function compareTriangulatedLandmarksToReviewedSurface(
  input: LandmarkSurfaceResidualInput,
): LandmarkSurfaceResidualReport {
  if (!input || !ID.test(input.meshId) || !ID.test(input.avatarId) ||
      !ID.test(input.formId) || !ID.test(input.poseId) ||
      !HASH.test(input.sourceAssetSha256) || !HASH.test(input.sourceImageSha256) ||
      !['animal', 'humanoid'].includes(input.form) || !Array.isArray(input.triangulated)) {
    throw new Error('Invalid landmark surface residual identity or provenance.');
  }
  const evidence = input.evidence;
  if (!evidence || evidence.format !== 'pakachi-cluster-landmark-evidence' ||
      evidence.version !== 1 || evidence.formMappingConfirmed !== true ||
      evidence.avatarId !== input.avatarId || evidence.formId !== input.formId ||
      evidence.form !== input.form || evidence.sourceAssetSha256 !== input.sourceAssetSha256 ||
      evidence.sourceImageSha256 !== input.sourceImageSha256 ||
      !Array.isArray(evidence.correspondences)) {
    throw new Error('Landmark surface evidence does not match the selected source asset, image, avatar or form.');
  }

  const picks = evidence.correspondences.filter(item => item.meshId === input.meshId && item.poseId === input.poseId);
  const pickById = new Map<string, typeof picks[number]>();
  for (const pick of picks) {
    if (!pick || !ID.test(pick.landmarkId) || pick.origin !== 'user' || pick.policy !== 'locked' ||
        pickById.has(pick.landmarkId) || !ID.test(pick.partId) ||
        (pick.surfaceLayerId !== null && !ID.test(pick.surfaceLayerId)) ||
        !Number.isFinite(pick.radius) || pick.radius <= 0) {
      throw new Error('Invalid or duplicate reviewed surface correspondence.');
    }
    point(pick.position, 'reviewed surface');
    pickById.set(pick.landmarkId, pick);
  }

  const seen = new Set<string>();
  const rows: LandmarkSurfaceResidualRow[] = [];
  for (const seed of input.triangulated) {
    if (!seed || seed.avatarId !== input.avatarId || seed.formId !== input.formId ||
        seed.poseId !== input.poseId || !ID.test(seed.landmarkId) ||
        !ID.test(seed.partId) || (seed.surfaceLayerId != null && !ID.test(seed.surfaceLayerId)) ||
        !Number.isFinite(seed.radius) || seed.radius <= 0 ||
        !Number.isFinite(seed.confidence) || seed.confidence < 0 || seed.confidence > 1 ||
        seen.has(seed.landmarkId)) {
      throw new Error('Invalid, duplicate or mismatched triangulated landmark.');
    }
    seen.add(seed.landmarkId);
    const target = point(seed.position, 'triangulated');
    const pick = pickById.get(seed.landmarkId);
    if (!pick) {
      rows.push({
        landmarkId: seed.landmarkId, partId: seed.partId,
        surfaceLayerId: seed.surfaceLayerId ?? null,
        triangulatedPosition: target, reviewedSurfacePosition: null,
        displacement: null, distance: null, toleranceRadius: null,
        normalizedDistance: null, confidence: seed.confidence,
        status: 'missing-surface-pick',
      });
      continue;
    }
    if (pick.partId !== seed.partId || (pick.surfaceLayerId ?? null) !== (seed.surfaceLayerId ?? null)) {
      throw new Error('Triangulated landmark and reviewed surface pick disagree on anatomy or surface layer.');
    }
    const surface = point(pick.position, 'reviewed surface');
    const displacement: [number, number, number] = [
      target[0] - surface[0], target[1] - surface[1], target[2] - surface[2],
    ];
    const distance = Math.hypot(...displacement);
    const toleranceRadius = Math.min(seed.radius, pick.radius);
    const normalizedDistance = distance / toleranceRadius;
    rows.push({
      landmarkId: seed.landmarkId, partId: seed.partId,
      surfaceLayerId: seed.surfaceLayerId ?? null,
      triangulatedPosition: target, reviewedSurfacePosition: surface,
      displacement, distance, toleranceRadius, normalizedDistance,
      confidence: seed.confidence,
      status: normalizedDistance <= 1 ? 'within-radius' : 'outside-radius',
    });
  }
  const matchedIds = new Set(rows.filter(row => row.reviewedSurfacePosition).map(row => row.landmarkId));
  return {
    meshId: input.meshId, avatarId: input.avatarId, formId: input.formId,
    sourceAssetSha256: input.sourceAssetSha256, sourceImageSha256: input.sourceImageSha256,
    form: input.form, poseId: input.poseId, rows,
    matched: matchedIds.size,
    withinRadius: rows.filter(row => row.status === 'within-radius').length,
    outsideRadius: rows.filter(row => row.status === 'outside-radius').length,
    missingSurfacePick: rows.filter(row => row.status === 'missing-surface-pick').length,
    surfacePicksWithoutTriangulation: [...pickById.keys()].filter(id => !seen.has(id)).length,
    pointResidualsCompared: true, meshMutated: false, deformationApplied: false,
  };
}
