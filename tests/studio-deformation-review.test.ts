import test from 'node:test';
import assert from 'node:assert/strict';
import { createStudioDeformationReview, createStudioDeformationSnapshot, measureStudioDeformation, verifyStudioDeformationSnapshot, verifyStudioDeformationSnapshots } from '../src/studio-deformation-review.ts';
import { validStudioDeformationReviews } from '../src/studio-data.ts';
import { fingerprintMeshGeometry } from '../src/mesh-geometry-fingerprint.ts';
import type { LocalDeformationProposal } from '../src/cluster-landmark-local-deformation.ts';
import type { DeformationTopologyReport } from '../src/cluster-landmark-deformation-validation.ts';

const proposal:LocalDeformationProposal={
 meshId:'Mesh:Head.01',avatarId:'pakachi',formId:'animal-front',form:'animal',poseId:'front',
 sourceAssetSha256:'a'.repeat(64),sourceImageSha256:'b'.repeat(64),sourceGeometrySha256:'c'.repeat(64),
 sourcePositions:[[0,0,0],[1,0,0],[2,0,0]],positions:[[0,0,0],[1,0,0],[2,0,0]],displacements:[[0,0,0],[0.3,0,0],[0,0.4,0]],anchorsUsed:1,anchorsIgnored:0,affectedVertexCount:2,
 maxDisplacement:0.4,configuredMaxDisplacement:0.5,topologyValidated:false,selfIntersectionChecked:false,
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
 assert.deepEqual(record.deformationMetrics,{vertexCount:3,affectedVertexCount:2,maxDisplacement:0.4,meanDisplacement:0.2333333333333333,rmsDisplacement:Math.sqrt(0.25/3)});
 const reordered={...proposal,positions:[[0,0,0],[1,0,0],[2,0,0]] as [number,number,number][]};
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

test('review metrics are derived from actual deltas and reject inconsistent proposal summaries',()=>{
 const metrics=measureStudioDeformation(proposal);
 assert.equal(metrics.vertexCount,3);assert.equal(metrics.affectedVertexCount,2);
 assert.equal(metrics.maxDisplacement,0.4);
 assert.throws(()=>measureStudioDeformation({...proposal,affectedVertexCount:1}),/Deformationskennzahlen/);
 assert.throws(()=>measureStudioDeformation({...proposal,displacements:[[0,0,0],[0.8,0,0],[0,0,0]]}),/Obergrenze/);
});
test('persisted review metrics are bounded and internally ordered',async()=>{
 const record=await createStudioDeformationReview(proposal,report,'accepted','review-metrics','2026-12-06T22:00:00.000Z');
 assert.equal(validStudioDeformationReviews([record]),true);
 assert.equal(validStudioDeformationReviews([{...record,deformationMetrics:{...record.deformationMetrics!,rmsDisplacement:0.1}}]),false);
 assert.equal(validStudioDeformationReviews([{...record,deformationMetrics:{...record.deformationMetrics!,vertexCount:2_000_001}}]),false);
 assert.equal(validStudioDeformationReviews([{...record,deformationMetrics:{...record.deformationMetrics!,extra:1}}]),false);
});

test('persisted snapshot digest detects altered vertices and metadata',async()=>{
 const geometryHash=await fingerprintMeshGeometry(new Float64Array([0,0,0,1,0,0,2,0,0]));
 const snapshotProposal={...proposal,sourceGeometrySha256:geometryHash,positions:[[0,0,0],[1.3,0,0],[2,0.4,0]] as [number,number,number][]};
 const snapshotReport={...report,sourceGeometrySha256:geometryHash} as DeformationTopologyReport;
 const record=await createStudioDeformationReview(snapshotProposal,snapshotReport,'accepted','snapshot-integrity','2026-12-06T22:00:00.000Z');
 const snapshot=await createStudioDeformationSnapshot(snapshotProposal,record);
 assert.equal(await verifyStudioDeformationSnapshot(snapshot),true);
 assert.equal(await verifyStudioDeformationSnapshot({...snapshot,proposedPositions:[[9,9,9],...snapshot.proposedPositions.slice(1)]}),false);
 assert.equal(await verifyStudioDeformationSnapshot({...snapshot,meshId:'Mesh:Other'}),false);
});

test('exact geometry snapshots preserve source and proposed vertices and bind to the review',async()=>{
 const geometryHash=await fingerprintMeshGeometry(new Float64Array([0,0,0,1,0,0,2,0,0]));
 const snapshotProposal={...proposal,sourceGeometrySha256:geometryHash,positions:[[0,0,0],[1.3,0,0],[2,0.4,0]] as [number,number,number][]};
 const snapshotReport={...report,sourceGeometrySha256:geometryHash} as DeformationTopologyReport;
 const record=await createStudioDeformationReview(snapshotProposal,snapshotReport,'accepted','snapshot-review','2026-12-06T22:00:00.000Z');const snapshot=await createStudioDeformationSnapshot(snapshotProposal,record);
 assert.equal(snapshot.reviewId,record.id);assert.equal(snapshot.vertexCount,3);assert.deepEqual(snapshot.sourcePositions,snapshotProposal.sourcePositions);assert.deepEqual(snapshot.proposedPositions,snapshotProposal.positions);assert.match(snapshot.snapshotSha256,/^[a-f0-9]{64}$/);
 await assert.rejects(()=>createStudioDeformationSnapshot({...snapshotProposal,sourcePositions:[[9,9,9],[1,0,0],[2,0,0]]},record));await assert.rejects(()=>createStudioDeformationSnapshot({...snapshotProposal,positions:[[Number.NaN,0,0],[1,0,0],[2,0,0]]},record));
});

test('project-load snapshot gate rejects altered or malformed snapshots and accepts intact sets',async()=>{
 const geometryHash=await fingerprintMeshGeometry(new Float64Array([0,0,0,1,0,0,2,0,0]));
 const snapshotProposal={...proposal,sourceGeometrySha256:geometryHash,positions:[[0,0,0],[1.3,0,0],[2,0.4,0]] as [number,number,number][]};
 const snapshotReport={...report,sourceGeometrySha256:geometryHash} as DeformationTopologyReport;
 const record=await createStudioDeformationReview(snapshotProposal,snapshotReport,'accepted','snapshot-load-gate','2026-12-06T22:00:00.000Z');
 const snapshot=await createStudioDeformationSnapshot(snapshotProposal,record);
 const restored=JSON.parse(JSON.stringify(snapshot));
 assert.deepEqual(restored,snapshot);
 assert.equal(await verifyStudioDeformationSnapshots([restored]),true);
 assert.equal(await verifyStudioDeformationSnapshots([JSON.parse(JSON.stringify({...snapshot,proposedPositions:[[8,8,8],...snapshot.proposedPositions.slice(1)]}))]),false);
 assert.equal(await verifyStudioDeformationSnapshots([null as never]),false);
 assert.equal(await verifyStudioDeformationSnapshots(Array.from({length:33},()=>snapshot)),false);
});
