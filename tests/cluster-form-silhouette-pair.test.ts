import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createUnclassifiedClusterManifest } from '../src/cluster-inventory.ts';
import type { ClusterMeshBinding, ClusterMeshInventory } from '../src/cluster-inventory.ts';
import type { ImageReferenceDocument } from '../src/image-reference.ts';
import type { ClusterFormSilhouettePairSide } from '../src/cluster-form-silhouette-pair.ts';
import { compareSelectedClusterFormSilhouettePair } from '../src/cluster-form-silhouette-pair.ts';

const frame = 'pakachi-root';
const cameraToWorld = [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1];

function side(form: 'animal' | 'humanoid', formId: string, imageHash: string): ClusterFormSilhouettePairSide {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1,-1,0, 1,-1,0, 0,1,0], 3));
  geometry.setIndex([0,1,2]);
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial());
  mesh.position.z = 2;
  mesh.updateMatrixWorld(true);
  const inventory: ClusterMeshInventory = {
    schemaVersion: 1,
    sourceAssetSha256: 'a'.repeat(64),
    meshes: [{id:'body-mesh',sourceMeshIndex:0,sourceMeshName:'Body',primitiveIndex:0,vertexCount:3,triangleCount:1}],
    totals: {meshes:1,vertices:3,triangles:1},
  };
  const manifest = createUnclassifiedClusterManifest(inventory, form, '2026-11-29T00:00:00.000Z');
  const binding: ClusterMeshBinding = {
    meshId:'body-mesh',mesh,geometry,
    positions:new Float64Array([-1,-1,0,1,-1,0,0,1,0]),
    indices:new Uint32Array([0,1,2]),meshWorld:mesh.matrixWorld.toArray(),
  };
  const document: ImageReferenceDocument = {
    format:'pakachi-image-reference',version:1,
    source:{sha256:imageHash.repeat(64),width:16,height:16},
    regions:[{id:'region-'+form,label:form,kind:'form',status:'confirmed',geometry:{type:'polygon',points:[{x:6,y:10},{x:10,y:10},{x:8,y:6}]}}],
    views:[{id:'view-front',label:'Front',regionIds:['region-'+form]}],
    forms:[{id:formId,label:form,viewIds:['view-front']}],
    avatars:[{id:'avatar-pakachi',label:'PaKaChi',formIds:[formId]}],
    cameraCalibrations:[{id:'cal-'+form,sourceImageSha256:imageHash.repeat(64),avatarId:'avatar-pakachi',formId,poseId:'neutral',viewId:'view-front',coordinateFrameId:frame,fx:.25,fy:.25,cx:.5,cy:.5,cameraToWorld}],
  };
  return {
    document,manifest,bindings:[binding],
    selection:{avatarId:'avatar-pakachi',formId,viewId:'view-front',regionId:'region-'+form,poseId:'neutral',targetForm:form,meshCoordinateFrameId:frame},
  };
}

function fixture() {
  return {
    animal: side('animal','animal-form','b'),
    humanoid: side('humanoid','humanoid-form','c'),
  };
}

test('compares both original forms atomically and reports per-form plus pair metrics', () => {
  const result = compareSelectedClusterFormSilhouettePair(fixture());
  assert.equal(result.avatarId,'avatar-pakachi');
  assert.equal(result.animal.intersectionOverUnion,1);
  assert.equal(result.humanoid.intersectionOverUnion,1);
  assert.equal(result.meanIntersectionOverUnion,1);
  assert.equal(result.minimumIntersectionOverUnion,1);
  assert.equal(result.meanPrecision,1);
  assert.equal(result.meanRecall,1);
});

test('rejects swapped form slots and different reference avatars', () => {
  const f = fixture();
  assert.throws(() => compareSelectedClusterFormSilhouettePair({
    ...f, animal:{...f.animal,selection:{...f.animal.selection,targetForm:'humanoid'}},
  }),/matching slots/i);
  assert.throws(() => compareSelectedClusterFormSilhouettePair({
    ...f, humanoid:{...f.humanoid,selection:{...f.humanoid.selection,avatarId:'another-avatar'}},
  }),/same explicitly selected reference avatar/i);
});

test('does not return a partial pair when one form lacks its exact calibration', () => {
  const f = fixture();
  f.humanoid.document.cameraCalibrations = [];
  assert.throws(() => compareSelectedClusterFormSilhouettePair(f),/No exact camera calibration/i);
});
