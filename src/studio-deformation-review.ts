import type { LocalDeformationProposal } from './cluster-landmark-local-deformation.ts';
import type { DeformationTopologyReport } from './cluster-landmark-deformation-validation.ts';
import type { StudioDeformationReview, StudioDeformationMetrics, StudioDeformationSnapshot } from './studio-data.ts';
import { MAX_STUDIO_DEFORMATION_SNAPSHOT_BYTES, MAX_STUDIO_DEFORMATION_SNAPSHOT_VERTICES } from './studio-data.ts';
import { fingerprintMeshGeometry } from './mesh-geometry-fingerprint.ts';

/** Deterministic, review-time measurements; not a geometry snapshot. */
export function measureStudioDeformation(proposal:LocalDeformationProposal):StudioDeformationMetrics {
  if(!proposal||!Array.isArray(proposal.positions)||!Array.isArray(proposal.displacements)||
     proposal.positions.length===0||proposal.positions.length!==proposal.displacements.length||proposal.positions.length>2_000_000)
    throw new Error('Deformationsvorschlag besitzt keine passende, begrenzte Vertex-/Delta-Liste.');
  let affectedVertexCount=0,maxDisplacement=0,sum=0,sumSquares=0;
  for(let i=0;i<proposal.displacements.length;i++){
    const point=proposal.positions[i],delta=proposal.displacements[i];
    if(!Array.isArray(point)||point.length!==3||!point.every(Number.isFinite)||!Array.isArray(delta)||delta.length!==3||!delta.every(Number.isFinite))
      throw new Error('Deformationsvorschlag enthält ungültige Vertex-/Delta-Werte.');
    const magnitude=Math.hypot(delta[0],delta[1],delta[2]);
    if(!Number.isFinite(magnitude)||magnitude>proposal.configuredMaxDisplacement+1e-9)
      throw new Error('Deformationsdelta überschreitet die konfigurierte Obergrenze.');
    if(magnitude>1e-12)affectedVertexCount++;
    maxDisplacement=Math.max(maxDisplacement,magnitude);sum+=magnitude;sumSquares+=magnitude*magnitude;
  }
  const meanDisplacement=sum/proposal.displacements.length;
  const rmsDisplacement=Math.sqrt(sumSquares/proposal.displacements.length);
  if(affectedVertexCount!==proposal.affectedVertexCount||Math.abs(maxDisplacement-proposal.maxDisplacement)>1e-9)
    throw new Error('Deformationskennzahlen stimmen nicht mit den tatsächlichen Deltas überein.');
  return {vertexCount:proposal.positions.length,affectedVertexCount,maxDisplacement,meanDisplacement,rmsDisplacement};
}

function canonical(value:unknown):unknown {
  if(Array.isArray(value))return value.map(canonical);
  if(value&&typeof value==='object'){
    const record=value as Record<string,unknown>;
    return Object.fromEntries(Object.keys(record).sort().map(key=>[key,canonical(record[key])]));
  }
  return value;
}

/** Creates an audit record only after an explicit human decision on the exact validated preview. */
export async function createStudioDeformationReview(
  proposal:LocalDeformationProposal,
  report:DeformationTopologyReport,
  decision:'accepted'|'rejected',
  id:string,
  reviewedAt:string,
):Promise<StudioDeformationReview>{
  if(!proposal||!report||report.status!=='safe-for-human-review'||report.exportable!==false||
     report.sourceGeometryMutated!==false||proposal.exportable!==false||proposal.sourceGeometryMutated!==false||
     proposal.topologyValidated!==false||proposal.selfIntersectionChecked!==false||
     report.meshId!==proposal.meshId||report.avatarId!==proposal.avatarId||report.formId!==proposal.formId||
     report.form!==proposal.form||report.poseId!==proposal.poseId||
     report.sourceAssetSha256!==proposal.sourceAssetSha256||report.sourceImageSha256!==proposal.sourceImageSha256||
     report.sourceGeometrySha256!==proposal.sourceGeometrySha256||
     !['accepted','rejected'].includes(decision)||
     !/^[a-z0-9][a-z0-9_-]{0,127}$/.test(id)||
     !/^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}[.][0-9]{3}Z$/.test(reviewedAt)||
     !Number.isFinite(Date.parse(reviewedAt)))throw new Error('Review-Entscheidung passt nicht zu einer gültigen, aktuellen Deformationsprüfung.');
  const deformationMetrics=measureStudioDeformation(proposal);
  const serialized=JSON.stringify(canonical(proposal));
  const digest=await globalThis.crypto.subtle.digest('SHA-256',new TextEncoder().encode(serialized));
  const proposalSha256=Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('');
  return {
    id,avatarId:proposal.avatarId,formId:proposal.formId,form:proposal.form,poseId:proposal.poseId,meshId:proposal.meshId,
    sourceAssetSha256:proposal.sourceAssetSha256,sourceImageSha256:proposal.sourceImageSha256,
    sourceGeometrySha256:proposal.sourceGeometrySha256,proposalSha256,deformationMetrics,decision,reviewer:'user',reviewedAt,
  };
}

/** Recomputes the persisted snapshot digest; structural validation alone cannot detect edited vertex arrays. */
export async function verifyStudioDeformationSnapshot(snapshot:StudioDeformationSnapshot):Promise<boolean>{
 try{
  if(!snapshot||typeof snapshot!=='object'||!Array.isArray(snapshot.sourcePositions)||!Array.isArray(snapshot.proposedPositions)||typeof snapshot.snapshotSha256!=='string'||!/^[a-f0-9]{64}$/.test(snapshot.snapshotSha256))return false;
  const {snapshotSha256,...payload}=snapshot;
  const serialized=JSON.stringify(canonical(payload));
  if(typeof serialized!=='string')return false;
  const digest=await globalThis.crypto.subtle.digest('SHA-256',new TextEncoder().encode(serialized));
  const actual=Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('');
  return actual===snapshotSha256;
 }catch{return false;}
}

/** Verifies every persisted snapshot before a project is installed in the player or Studio. */
export async function verifyStudioDeformationSnapshots(snapshots:readonly StudioDeformationSnapshot[]):Promise<boolean>{
 if(!Array.isArray(snapshots)||snapshots.length>32)return false;
 for(const snapshot of snapshots)if(!await verifyStudioDeformationSnapshot(snapshot))return false;
 return true;
}

/** Creates an exact, bounded snapshot linked to the review; never grants geometry/export approval. */
export async function createStudioDeformationSnapshot(proposal:LocalDeformationProposal,review:StudioDeformationReview):Promise<StudioDeformationSnapshot>{
 const count=proposal?.positions?.length;
 if(!proposal||!review||!Array.isArray(proposal.sourcePositions)||!Array.isArray(proposal.positions)||!count||count>MAX_STUDIO_DEFORMATION_SNAPSHOT_VERTICES||proposal.sourcePositions.length!==count||proposal.displacements.length!==count||review.avatarId!==proposal.avatarId||review.formId!==proposal.formId||review.form!==proposal.form||review.poseId!==proposal.poseId||review.meshId!==proposal.meshId||review.sourceAssetSha256!==proposal.sourceAssetSha256||review.sourceImageSha256!==proposal.sourceImageSha256||review.sourceGeometrySha256!==proposal.sourceGeometrySha256)throw new Error('Geometrie-Snapshot passt nicht zur begrenzten, geprüften Review-Quelle.');
 const copy=(list:unknown[],label:string)=>list.map(point=>{if(!Array.isArray(point)||point.length!==3||!point.every(n=>typeof n==='number'&&Number.isFinite(n)&&Math.abs(n)<=1_000_000))throw new Error('Snapshot enthält ungültige '+label+'.');return [point[0],point[1],point[2]] as [number,number,number];});
 const snapshot={reviewId:review.id,avatarId:review.avatarId,formId:review.formId,form:review.form,poseId:review.poseId,meshId:review.meshId,sourceAssetSha256:review.sourceAssetSha256,sourceImageSha256:review.sourceImageSha256,sourceGeometrySha256:review.sourceGeometrySha256,proposalSha256:review.proposalSha256,vertexCount:count,sourcePositions:copy(proposal.sourcePositions,'Quellvertices'),proposedPositions:copy(proposal.positions,'Zielvertices')};
 const fingerprintInput=new Float64Array(count*3);for(let i=0;i<count;i++){
  const source=snapshot.sourcePositions[i]!,target=snapshot.proposedPositions[i]!,delta=proposal.displacements[i]!;
  if(!Array.isArray(delta)||delta.length!==3||!delta.every(Number.isFinite)||target.some((value,axis)=>Math.abs(value-(source[axis]!+delta[axis]!))>1e-10))throw new Error('Vorgeschlagene Vertexpositionen stimmen nicht mit den gespeicherten Deltas überein.');
  fingerprintInput[i*3]=source[0];fingerprintInput[i*3+1]=source[1];fingerprintInput[i*3+2]=source[2];
 }
 if(await fingerprintMeshGeometry(fingerprintInput)!==review.sourceGeometrySha256)throw new Error('Snapshot-Quellvertices stimmen nicht mit dem Geometrie-Fingerprint der Review überein.');
 const serialized=JSON.stringify(canonical(snapshot));if(serialized.length>MAX_STUDIO_DEFORMATION_SNAPSHOT_BYTES)throw new Error('Geometrie-Snapshot überschreitet das Speicherlimit von 5 MB; Review kann ohne Snapshot nicht gespeichert werden.');
 const digest=await globalThis.crypto.subtle.digest('SHA-256',new TextEncoder().encode(serialized));return {...snapshot,snapshotSha256:Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('')};
}
