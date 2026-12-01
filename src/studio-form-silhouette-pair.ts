import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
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
  /** Root of the currently displayed model; the inactive GLB is loaded from the saved pair. */
  activeRoot: THREE.Object3D;
  document: ImageReferenceDocument;
  animalSelection: ClusterFormSilhouetteSelection;
  humanoidSelection: ClusterFormSilhouetteSelection;
  catalog?: Cluster2DSemanticCatalog;
  /** Test seam; production uses GLTFLoader.parseAsync for the persisted inactive GLB. */
  parseModel?: (buffer: ArrayBuffer) => Promise<{ scene: THREE.Object3D }>;
}

function decodeModelAsset(base64: string): ArrayBuffer {
  if (!base64 || base64.length % 4 !== 0 ||
      !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(base64)) {
    throw new Error('Das gespeicherte zweite GLB ist kein gültiges Base64-Asset.');
  }
  const binary = atob(base64);
  const bytes = Uint8Array.from(binary, character => character.charCodeAt(0));
  return bytes.buffer;
}

async function parsePersistedGLB(buffer: ArrayBuffer): Promise<{ scene: THREE.Object3D }> {
  const gltf = await new GLTFLoader().parseAsync(buffer, '');
  return { scene: gltf.scene };
}

/**
 * Loads the inactive form from the persisted model pair and compares it with
 * the active Studio scene. The active/inactive slots are resolved only through
 * pair.activeForm; no caller-supplied second scene can be accidentally swapped.
 */
export async function compareStudioFormModelPairSilhouettes(
  input: StudioFormSilhouettePairInput,
): Promise<ClusterFormSilhouettePairReport> {
  const { pair, activeModel, activeRoot, document, animalSelection, humanoidSelection, catalog } = input;
  if (!pair || !validStudioFormModelPair(pair, pair.avatarId, activeModel)) {
    throw new Error('Das gespeicherte Tier-/Arbeitsform-Modellpaar passt nicht zum aktiven Quellmodell.');
  }
  if (animalSelection.targetForm !== 'animal' || humanoidSelection.targetForm !== 'humanoid' ||
      animalSelection.avatarId !== pair.avatarId || humanoidSelection.avatarId !== pair.avatarId ||
      animalSelection.formId !== pair.animal.formId || humanoidSelection.formId !== pair.humanoid.formId) {
    throw new Error('Beide Silhouettenauswahlen müssen die kanonischen Formen und gespeicherten Form-IDs desselben Studio-Avatars referenzieren.');
  }

  const inactiveForm = pair.activeForm === 'animal' ? 'humanoid' : 'animal';
  const inactiveAsset = pair[inactiveForm];
  const inactiveGLTF = await (input.parseModel ?? parsePersistedGLB)(decodeModelAsset(inactiveAsset.model));
  if (!(inactiveGLTF.scene instanceof THREE.Object3D) || inactiveGLTF.scene === activeRoot) {
    throw new Error('Das inaktive Modell konnte nicht als separate GLTF-Szene geladen werden.');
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

  const animalRoot = pair.activeForm === 'animal' ? activeRoot : inactiveGLTF.scene;
  const humanoidRoot = pair.activeForm === 'humanoid' ? activeRoot : inactiveGLTF.scene;
  const [animal, humanoid] = await Promise.all([
    createSide(animalRoot, pair.animal.model, 'animal', animalSelection),
    createSide(humanoidRoot, pair.humanoid.model, 'humanoid', humanoidSelection),
  ]);
  return compareSelectedClusterFormSilhouettePair({ animal, humanoid });
}
