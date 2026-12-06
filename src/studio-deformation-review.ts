import type { LocalDeformationProposal } from './cluster-landmark-local-deformation.ts';
import type { DeformationTopologyReport } from './cluster-landmark-deformation-validation.ts';
import type { StudioDeformationReview } from './studio-data.ts';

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
  const serialized=JSON.stringify(canonical(proposal));
  const digest=await globalThis.crypto.subtle.digest('SHA-256',new TextEncoder().encode(serialized));
  const proposalSha256=Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('');
  return {
    id,avatarId:proposal.avatarId,formId:proposal.formId,form:proposal.form,poseId:proposal.poseId,meshId:proposal.meshId,
    sourceAssetSha256:proposal.sourceAssetSha256,sourceImageSha256:proposal.sourceImageSha256,
    sourceGeometrySha256:proposal.sourceGeometrySha256,proposalSha256,decision,reviewer:'user',reviewedAt,
  };
}
