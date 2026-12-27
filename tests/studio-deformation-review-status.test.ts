import test from 'node:test';
import assert from 'node:assert/strict';
import { assessStudioDeformationReviews, assessStudioDeformationSnapshotReferences } from '../src/studio-deformation-review-status.ts';
import type { StudioDeformationReview } from '../src/studio-data.ts';

const review=(overrides:Partial<StudioDeformationReview>={}):StudioDeformationReview=>({
 id:'review-1',avatarId:'pakachi',formId:'animal-front',form:'animal',poseId:'front',meshId:'Mesh:Head.01',
 sourceAssetSha256:'a'.repeat(64),sourceImageSha256:'b'.repeat(64),sourceGeometrySha256:'c'.repeat(64),
 proposalSha256:'d'.repeat(64),decision:'accepted',reviewer:'user',reviewedAt:'2026-12-06T22:00:00.000Z',...overrides
});
const source={
 avatarId:'pakachi',formId:'animal-front',form:'animal' as const,sourceAssetSha256:'a'.repeat(64),
 sourceImageSha256:'b'.repeat(64),meshes:[{meshId:'Mesh:Head.01',sourceGeometrySha256:'c'.repeat(64)}]
};

test('matching source bindings keep an audit entry source-current without granting approval',()=>{
 const result=assessStudioDeformationReviews([review()],source);
 assert.equal(result[0]?.status,'source-current');
 assert.deepEqual(result[0]?.reasons,[]);
 assert.equal(result[0]?.review.decision,'accepted');
});
test('changed mesh geometry, asset, image or form identity marks the audit entry stale',()=>{
 for(const changed of [
  {...source,meshes:[{meshId:'Mesh:Head.01',sourceGeometrySha256:'e'.repeat(64)}]},
  {...source,sourceAssetSha256:'e'.repeat(64)},
  {...source,sourceImageSha256:'e'.repeat(64)},
  {...source,formId:'animal-side'}
 ]){
  assert.equal(assessStudioDeformationReviews([review()],changed)[0]?.status,'stale');
 }
});
test('missing mesh is stale while a review for the inactive form is not assessed as current',()=>{
 assert.equal(assessStudioDeformationReviews([review()],{...source,meshes:[]})[0]?.status,'stale');
 assert.equal(assessStudioDeformationReviews([review({form:'humanoid'})],source)[0]?.status,'other-form');
});
test('ambiguous or malformed current geometry inventories fail closed',()=>{
 assert.throws(()=>assessStudioDeformationReviews([review()],{...source,meshes:[...source.meshes,...source.meshes]}));
});

test('pinned snapshot references detect missing, duplicate and substituted snapshots',()=>{
 const pinned=review({snapshotSha256:'e'.repeat(64)});
 const snapshot={reviewId:pinned.id,avatarId:pinned.avatarId,formId:pinned.formId,form:pinned.form,poseId:pinned.poseId,meshId:pinned.meshId,sourceAssetSha256:pinned.sourceAssetSha256,sourceImageSha256:pinned.sourceImageSha256,sourceGeometrySha256:pinned.sourceGeometrySha256,proposalSha256:pinned.proposalSha256,snapshotSha256:'e'.repeat(64),vertexCount:1,sourcePositions:[[0,0,0]] as [number,number,number][],proposedPositions:[[0,0,0]] as [number,number,number][]};
 assert.deepEqual(assessStudioDeformationSnapshotReferences([pinned],[]),[{reviewId:pinned.id,reason:'Der im Review referenzierte Geometrie-Snapshot fehlt.'}]);
 assert.equal(assessStudioDeformationSnapshotReferences([pinned],[{...snapshot,snapshotSha256:'f'.repeat(64)}]).length,1);
 assert.match(assessStudioDeformationSnapshotReferences([pinned],[snapshot,snapshot])[0]!.reason,/mehrere/);
 assert.deepEqual(assessStudioDeformationSnapshotReferences([pinned],[snapshot]),[]);
 assert.deepEqual(assessStudioDeformationSnapshotReferences([review()],[ ]),[]);
});
