import test from 'node:test';
import assert from 'node:assert/strict';
import { createStudioDeformationReview } from '../src/studio-deformation-review.ts';
import type { LocalDeformationProposal } from '../src/cluster-landmark-local-deformation.ts';
import type { DeformationTopologyReport } from '../src/cluster-landmark-deformation-validation.ts';

const proposal:LocalDeformationProposal={
 meshId:'Mesh:Head.01',avatarId:'pakachi',formId:'animal-front',form:'animal',poseId:'front',
 sourceAssetSha256:'a'.repeat(64),sourceImageSha256:'b'.repeat(64),sourceGeometrySha256:'c'.repeat(64),
 positions:[[0,0,0]],displacements:[[0,0,0]],anchorsUsed:1,anchorsIgnored:0,affectedVertexCount:0,
 maxDisplacement:0,configuredMaxDisplacement:0.1,topologyValidated:false,selfIntersectionChecked:false,
 sourceGeometryMutated:false,exportable:false
};
const report={
 status:'safe-for-human-review',meshId:proposal.meshId,avatarId:proposal.avatarId,formId:proposal.formId,form:proposal.form,
 poseId:proposal.poseId,sourceAssetSha256:proposal.sourceAssetSha256,sourceImageSha256:proposal.sourceImageSha256,
 sourceGeometrySha256:proposal.sourceGeometrySha256,baseline:{},proposed:{},baselineIntersections:{},proposedIntersections:{},
 flippedFaceCount:0,reasons:[],sourceGeometryMutated:false,exportable:false
} as unknown as DeformationTopologyReport;

test('explicit review records bind the exact topology-checked proposal and canonical hash',async()=>{
 const record=await createStudioDeformationReview(proposal,report,'accepted','review-1','2026-12-06T22:00:00.000Z');
 assert.equal(record.decision,'accepted');assert.equal(record.reviewer,'user');
 assert.match(record.proposalSha256,/^[a-f0-9]{64}$/);assert.equal(record.meshId,'Mesh:Head.01');
 const reordered={...proposal,positions:[[0,0,0] as [number,number,number]]};
 const second=await createStudioDeformationReview(reordered,report,'rejected','review-2','2026-12-06T22:00:00.000Z');
 assert.equal(second.proposalSha256,record.proposalSha256);
});
test('review creation rejects a stale or mismatched topology report',async()=>{
 await assert.rejects(()=>createStudioDeformationReview(proposal,{...report,sourceGeometrySha256:'d'.repeat(64)} as unknown as DeformationTopologyReport,'accepted','review-1','2026-12-06T22:00:00.000Z'));
 await assert.rejects(()=>createStudioDeformationReview(proposal,{...report,status:'rejected'} as DeformationTopologyReport,'accepted','review-1','2026-12-06T22:00:00.000Z'));
 await assert.rejects(()=>createStudioDeformationReview(proposal,report,'accepted','review-1','yesterday'));
});
test('review creation refuses reports that claim mutation or exportability',async()=>{
 await assert.rejects(()=>createStudioDeformationReview(proposal,{...report,exportable:true} as unknown as DeformationTopologyReport,'accepted','review-1','2026-12-06T22:00:00.000Z'));
});
