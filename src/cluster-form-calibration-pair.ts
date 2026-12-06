import type { ImageReferenceDocument } from './image-reference.ts';
import { createLandmarkTriangulationQualityReport } from './studio-landmark-projection.ts';
import type { LandmarkTriangulationOptions } from './cluster-landmark-projection.ts';
import type { LandmarkTriangulationQualityReport } from './studio-landmark-projection.ts';

export interface ClusterFormCalibrationPairSide {
  document: ImageReferenceDocument;
  identity: {
    avatarId: string;
    formId: string;
    poseId: string;
    targetForm: 'animal' | 'humanoid';
  };
}

export interface ClusterFormCalibrationPairInput {
  animal: ClusterFormCalibrationPairSide;
  humanoid: ClusterFormCalibrationPairSide;
}

export interface ClusterFormCalibrationPairReport {
  avatarId: string;
  animal: LandmarkTriangulationQualityReport;
  humanoid: LandmarkTriangulationQualityReport;
  totals: {
    landmarks: number;
    ready: number;
    rejected: number;
    missingObservations: number;
  };
  policy: 'read-only';
  automaticCalibrationApplied: false;
  triangulatedPositionsExported: false;
}

/**
 * Evaluates calibration and triangulation quality for both canonical PaKaChi
 * forms as one report. A malformed side rejects the whole operation; valid but
 * incomplete calibration remains visible as per-landmark missing/rejected data.
 * No 3D points are exported and no source/model data is mutated.
 */
export function createClusterFormCalibrationPairReport(
  input: ClusterFormCalibrationPairInput,
  options: LandmarkTriangulationOptions = {},
): ClusterFormCalibrationPairReport {
  if (!input?.animal || !input?.humanoid ||
      input.animal.identity?.targetForm !== 'animal' ||
      input.humanoid.identity?.targetForm !== 'humanoid') {
    throw new Error('A calibration pair requires animal and humanoid sides in their matching slots.');
  }
  const animalIdentity = input.animal.identity;
  const humanoidIdentity = input.humanoid.identity;
  if (!animalIdentity.avatarId || animalIdentity.avatarId !== humanoidIdentity.avatarId) {
    throw new Error('Both forms must belong to the same explicitly selected reference avatar.');
  }

  // Build both reports before returning anything: callers never receive a
  // misleading one-sided result when the other source document is invalid.
  const animal = createLandmarkTriangulationQualityReport(
    input.animal.document,
    { avatarId: animalIdentity.avatarId, formId: animalIdentity.formId, poseId: animalIdentity.poseId },
    options,
  );
  const humanoid = createLandmarkTriangulationQualityReport(
    input.humanoid.document,
    { avatarId: humanoidIdentity.avatarId, formId: humanoidIdentity.formId, poseId: humanoidIdentity.poseId },
    options,
  );

  return {
    avatarId: animalIdentity.avatarId,
    animal,
    humanoid,
    totals: {
      landmarks: animal.items.length + humanoid.items.length,
      ready: animal.readyCount + humanoid.readyCount,
      rejected: animal.rejectedCount + humanoid.rejectedCount,
      missingObservations: animal.missingObservationCount + humanoid.missingObservationCount,
    },
    policy: 'read-only',
    automaticCalibrationApplied: false,
    triangulatedPositionsExported: false,
  };
}
