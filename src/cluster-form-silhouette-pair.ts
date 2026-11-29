import type { ClusterManifest } from './cluster-architecture.ts';
import type { ClusterMeshBinding } from './cluster-inventory.ts';
import type { ImageReferenceDocument } from './image-reference.ts';
import { compareSelectedClusterFormSilhouette } from './cluster-form-silhouette-session.ts';
import type { ClusterFormSilhouetteSelection } from './cluster-form-silhouette-session.ts';
import type { ClusterSilhouetteComparisonReport } from './cluster-form-silhouette.ts';

export interface ClusterFormSilhouettePairSide {
  document: ImageReferenceDocument;
  selection: ClusterFormSilhouetteSelection;
  manifest: ClusterManifest;
  bindings: readonly ClusterMeshBinding[];
  worldToCoordinateFrame?: readonly number[];
}

export interface ClusterFormSilhouettePairInput {
  animal: ClusterFormSilhouettePairSide;
  humanoid: ClusterFormSilhouettePairSide;
}

export interface ClusterFormSilhouettePairReport {
  avatarId: string;
  animal: ClusterSilhouetteComparisonReport;
  humanoid: ClusterSilhouetteComparisonReport;
  meanIntersectionOverUnion: number;
  minimumIntersectionOverUnion: number;
  meanPrecision: number;
  meanRecall: number;
}

/**
 * Compares both canonical PaKaChi forms as one atomic, read-only review.
 * Both sides must resolve to the same explicitly selected avatar, and each
 * must independently pass the exact source-image/calibration/form checks.
 * No partial report is returned when either side is not ready.
 */
export function compareSelectedClusterFormSilhouettePair(
  input: ClusterFormSilhouettePairInput,
): ClusterFormSilhouettePairReport {
  if (!input?.animal || !input?.humanoid) {
    throw new Error('A complete animal and humanoid silhouette pair is required.');
  }
  const animalSelection = input.animal.selection;
  const humanoidSelection = input.humanoid.selection;
  if (!animalSelection || !humanoidSelection ||
      animalSelection.targetForm !== 'animal' || humanoidSelection.targetForm !== 'humanoid') {
    throw new Error('The pair must contain the animal form and the humanoid work form in their matching slots.');
  }
  if (animalSelection.avatarId !== humanoidSelection.avatarId) {
    throw new Error('Both PaKaChi forms must belong to the same explicitly selected reference avatar.');
  }

  const animal = compareSelectedClusterFormSilhouette(input.animal);
  const humanoid = compareSelectedClusterFormSilhouette(input.humanoid);
  return {
    avatarId: animalSelection.avatarId,
    animal,
    humanoid,
    meanIntersectionOverUnion: (animal.intersectionOverUnion + humanoid.intersectionOverUnion) / 2,
    minimumIntersectionOverUnion: Math.min(animal.intersectionOverUnion, humanoid.intersectionOverUnion),
    meanPrecision: (animal.precision + humanoid.precision) / 2,
    meanRecall: (animal.recall + humanoid.recall) / 2,
  };
}
