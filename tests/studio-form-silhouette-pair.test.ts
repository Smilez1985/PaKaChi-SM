import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { compareStudioFormModelPairSilhouettes } from '../src/studio-form-silhouette-pair.ts';
import type { StudioFormModelPair } from '../src/studio-form-model-pair.ts';
import type { ImageReferenceDocument } from '../src/image-reference.ts';
import type { ClusterFormSilhouetteSelection } from '../src/cluster-form-silhouette-session.ts';

const sourceHash = 'a'.repeat(64);
const frameId = 'pakachi-model-root';
const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const document: ImageReferenceDocument = {
  format: 'pakachi-image-reference', version: 1,
  source: { sha256: sourceHash, width: 100, height: 100 },
  regions: [
    { id: 'animal-region', label: 'Tierform', kind: 'form', status: 'confirmed', geometry: { type: 'rectangle', x: 0, y: 0, width: 100, height: 100 } },
    { id: 'work-region', label: 'Arbeitsform', kind: 'form', status: 'confirmed', geometry: { type: 'rectangle', x: 0, y: 0, width: 100, height: 100 } },
  ],
  views: [
    { id: 'animal-view', label: 'Tierform-Ansicht', regionIds: ['animal-region'] },
    { id: 'work-view', label: 'Arbeitsform-Ansicht', regionIds: ['work-region'] },
  ],
  forms: [
    { id: 'animal-form', label: 'Tierform', viewIds: ['animal-view'] },
    { id: 'work-form', label: 'Arbeitsform', viewIds: ['work-view'] },
  ],
  avatars: [{ id: 'pakachi', label: 'PaKaChi', formIds: ['animal-form', 'work-form'] }],
  cameraCalibrations: [
    { id: 'animal-camera', sourceImageSha256: sourceHash, avatarId: 'pakachi', formId: 'animal-form', poseId: 'animal-front', viewId: 'animal-view', coordinateFrameId: frameId, fx: .5, fy: .5, cx: .5, cy: .5, cameraToWorld: identity },
    { id: 'work-camera', sourceImageSha256: sourceHash, avatarId: 'pakachi', formId: 'work-form', poseId: 'work-front', viewId: 'work-view', coordinateFrameId: frameId, fx: .5, fy: .5, cx: .5, cy: .5, cameraToWorld: identity },
  ],
};
const selection = (targetForm: 'animal' | 'humanoid'): ClusterFormSilhouetteSelection => ({
  avatarId: 'pakachi',
  formId: targetForm === 'animal' ? 'animal-form' : 'work-form',
  viewId: targetForm === 'animal' ? 'animal-view' : 'work-view',
  regionId: targetForm === 'animal' ? 'animal-region' : 'work-region',
  poseId: targetForm === 'animal' ? 'animal-front' : 'work-front',
  targetForm,
  meshCoordinateFrameId: frameId,
});
const pair: StudioFormModelPair = {
  avatarId: 'pakachi', activeForm: 'animal',
  animal: { formId: 'animal-form', label: 'Tierform', model: 'QUJD', generationReference: {} as never },
  humanoid: { formId: 'work-form', label: 'Arbeitsform', model: 'REVG', generationReference: {} as never },
};
function modelRoot(name: string): THREE.Group {
  const root = new THREE.Group();
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([
    -.5, -.5, 1, .5, -.5, 1, 0, .5, 1,
  ], 3));
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial());
  mesh.name = name;
  root.add(mesh);
  return root;
}

test('builds two source-bound manifests and compares separate animal/work GLTF roots atomically', async () => {
  const report = await compareStudioFormModelPairSilhouettes({
    pair, activeModel: pair.animal.model,
    activeRoot: modelRoot('AnimalMesh'), parseModel: async () => ({ scene: modelRoot('WorkMesh') }),
    document, animalSelection: selection('animal'), humanoidSelection: selection('humanoid'),
  });
  assert.equal(report.avatarId, 'pakachi');
  assert.equal(report.animal.modelPixelCount > 0, true);
  assert.equal(report.humanoid.modelPixelCount > 0, true);
  assert.equal(report.animal.intersectionOverUnion, report.humanoid.intersectionOverUnion);
});

test('rejects reusing one scene root for both forms', async () => {
  const root = modelRoot('OnlyOneModel');
  await assert.rejects(() => compareStudioFormModelPairSilhouettes({
    pair, activeModel: pair.animal.model,
    activeRoot: root, parseModel: async () => ({ scene: root }),
    document, animalSelection: selection('animal'), humanoidSelection: selection('humanoid'),
  }), /separate GLTF-Szene/);
});

test('rejects a pair whose active model does not match the project model', async () => {
  await assert.rejects(() => compareStudioFormModelPairSilhouettes({
    pair, activeModel: pair.humanoid.model,
    activeRoot: modelRoot('AnimalMesh'), parseModel: async () => ({ scene: modelRoot('WorkMesh') }),
    document, animalSelection: selection('animal'), humanoidSelection: selection('humanoid'),
  }), /passt nicht zum aktiven Quellmodell/);
});

test('rejects wrong form slots before creating either manifest', async () => {
  await assert.rejects(() => compareStudioFormModelPairSilhouettes({
    pair, activeModel: pair.animal.model,
    activeRoot: modelRoot('AnimalMesh'), parseModel: async () => ({ scene: modelRoot('WorkMesh') }),
    document, animalSelection: selection('humanoid'), humanoidSelection: selection('animal'),
  }), /kanonischen Formen/);
});

test('loads the inactive GLB bytes from the correct saved pair slot', async () => {
  let parsed = '';
  await compareStudioFormModelPairSilhouettes({
    pair, activeModel: pair.animal.model, activeRoot: modelRoot('AnimalMesh'),
    parseModel: async buffer => {
      parsed = new TextDecoder().decode(buffer);
      return { scene: modelRoot('LoadedWorkMesh') };
    },
    document, animalSelection: selection('animal'), humanoidSelection: selection('humanoid'),
  });
  assert.equal(parsed, atob(pair.humanoid.model));
});

test('maps an active humanoid root and loads the animal slot as inactive', async () => {
  const humanoidPair = { ...pair, activeForm: 'humanoid' as const };
  let parsed = '';
  const report = await compareStudioFormModelPairSilhouettes({
    pair: humanoidPair, activeModel: humanoidPair.humanoid.model, activeRoot: modelRoot('ActiveWorkMesh'),
    parseModel: async buffer => {
      parsed = new TextDecoder().decode(buffer);
      return { scene: modelRoot('LoadedAnimalMesh') };
    },
    document, animalSelection: selection('animal'), humanoidSelection: selection('humanoid'),
  });
  assert.equal(parsed, atob(pair.animal.model));
  assert.equal(report.animal.modelPixelCount > 0, true);
  assert.equal(report.humanoid.modelPixelCount > 0, true);
});

test('rejects a selection whose reference form ID differs from its saved model slot', async () => {
  const wrongAnimal = { ...selection('animal'), formId: 'other-animal-form' };
  await assert.rejects(() => compareStudioFormModelPairSilhouettes({
    pair, activeModel: pair.animal.model,
    activeRoot: modelRoot('AnimalMesh'), parseModel: async () => ({ scene: modelRoot('WorkMesh') }),
    document, animalSelection: wrongAnimal, humanoidSelection: selection('humanoid'),
  }), /gespeicherten Form-IDs/);
});
