import * as THREE from 'three';
import type { Cluster2DSemanticCatalog } from './cluster-2d-classifier.ts';
import { collectClusterMeshInventory, resolveClusterMeshBindings } from './cluster-inventory.ts';
import type { ImageReferenceDocument } from './image-reference.ts';
import { compareSelectedClusterFormSilhouettePair } from './cluster-form-silhouette-pair.ts';
import type { ClusterFormSilhouettePairReport } from './cluster-form-silhouette-pair.ts';
import type { ClusterFormSilhouetteSelection } from './cluster-form-silhouette-session.ts';
import { createStudioFormManifest } from './studio-form-manifest.ts';
import type { StudioFormModelPair } from './studio-form-model-pair.ts';
import { validStudioFormModelPair } from './studio-form-model-pair.ts';

export interface StudioFormSilhouettePairInput {
  pair: StudioFormModelPair;
  activeModel: string;
  /** Parsed roots for the active and inactive pair slots; the active slot is derived from pair.activeForm. */
  activeRoot: THREE.Object3D;
  inactiveRoot: THREE.Object3D;
  document: ImageReferenceDocument;
  animalSelection: ClusterFormSilhouetteSelection;
  humanoidSelection: ClusterFormSilhouetteSelection;
  catalog?: Cluster2DSemanticCatalog;
}

/**
 * Bridges the persisted two-GLB Studio project to the atomic paired silhouette
 * comparator. Both model roots are explicit: the active model is never silently
 * reused for the inactive form. Asset hashes bind each manifest to its own GLB.
 */
export async function compareStudioFormModelPairSilhouettes(
  input: StudioFormSilhouettePairInput,
): Promise<ClusterFormSilhouettePairReport> {
  const { pair, activeModel, activeRoot, inactiveRoot, document, animalSelection, humanoidSelection, catalog } = input;
  if (!pair || !validStudioFormModelPair(pair, pair.avatarId, activeModel)) {
    throw new Error('Das gespeicherte Tier-/Arbeitsform-Modellpaar passt nicht zum aktiven Quellmodell.');
  }
  if (animalSelection.targetForm !== 'animal' || humanoidSelection.targetForm !== 'humanoid' ||
      animalSelection.avatarId !== pair.avatarId || humanoidSelection.avatarId !== pair.avatarId) {
    throw new Error('Beide Silhouettenauswahlen müssen die kanonischen Formen desselben Studio-Avatars referenzieren.');
  }
  if (activeRoot === inactiveRoot) {
    throw new Error('Tierform und Arbeitsform benötigen zwei getrennte, unabhängig geladene GLTF-Szenen.');
  }

  const createSide = async (
    root: THREE.Object3D,
    model: string,
    form: 'animal' | 'humanoid',
    selection: ClusterFormSilhouetteSelection,
  ) => {
    root.updateWorldMatrix(true, true);
    const manifest = await createStudioFormManifest(root, model, form, new Date().toISOString(), catalog);
    const inventory = collectClusterMeshInventory(root, manifest.sourceAssetSha256);
    const bindings = resolveClusterMeshBindings(root, inventory);
    return {
      document,
      selection,
      manifest,
      bindings,
      worldToCoordinateFrame: root.matrixWorld.clone().invert().toArray(),
    };
  };

  const animalRoot = pair.activeForm === 'animal' ? activeRoot : inactiveRoot;
  const humanoidRoot = pair.activeForm === 'humanoid' ? activeRoot : inactiveRoot;
  const [animal, humanoid] = await Promise.all([
    createSide(animalRoot, pair.animal.model, 'animal', animalSelection),
    createSide(humanoidRoot, pair.humanoid.model, 'humanoid', humanoidSelection),
  ]);
  return compareSelectedClusterFormSilhouettePair({ animal, humanoid });
}
