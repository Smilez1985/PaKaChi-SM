import type { StudioDeformationReview, StudioDeformationSnapshot } from './studio-data.ts';

export interface StudioDeformationReviewSource {
  avatarId: string;
  formId: string;
  form: 'animal'|'humanoid';
  sourceAssetSha256: string;
  sourceImageSha256: string;
  meshes: {meshId:string;sourceGeometrySha256:string}[];
}
export interface StudioDeformationReviewAssessment {
  review: StudioDeformationReview;
  status: 'source-current'|'stale'|'other-form'|'other-avatar';
  reasons: string[];
}

/**
 * Rechecks persisted audit entries against the currently loaded source.
 * "source-current" only means the source bindings still match; it does not
 * re-validate the historical proposal or turn the decision into export approval.
 */
export function assessStudioDeformationReviews(
  reviews: readonly StudioDeformationReview[],
  current: StudioDeformationReviewSource,
): StudioDeformationReviewAssessment[] {
  const hash=(value:string)=>/^[a-f0-9]{64}$/.test(value);
  if(!current||!['animal','humanoid'].includes(current.form)||
     !current.avatarId||!current.formId||!hash(current.sourceAssetSha256)||!hash(current.sourceImageSha256)||
     !Array.isArray(current.meshes))throw new Error('Aktueller Review-Quellkontext ist ungültig.');
  const meshHashes=new Map<string,string>();
  for(const mesh of current.meshes){
    if(!mesh||!mesh.meshId||!hash(mesh.sourceGeometrySha256)||meshHashes.has(mesh.meshId))
      throw new Error('Aktuelles Mesh-Fingerprint-Inventar ist ungültig oder mehrdeutig.');
    meshHashes.set(mesh.meshId,mesh.sourceGeometrySha256);
  }
  return reviews.map(review=>{
    if(review.avatarId!==current.avatarId)return {review,status:'other-avatar',reasons:['Ein anderer Avatar ist geladen.']};
    if(review.form!==current.form)return {review,status:'other-form',reasons:['Diese Sichtprüfung gehört zur anderen Avatar-Form.']};
    const reasons:string[]=[];
    if(review.formId!==current.formId)reasons.push('Form-ID stimmt nicht mehr überein.');
    if(review.sourceAssetSha256!==current.sourceAssetSha256)reasons.push('Quell-Asset hat sich geändert.');
    if(review.sourceImageSha256!==current.sourceImageSha256)reasons.push('Bildreferenz hat sich geändert.');
    const geometryHash=meshHashes.get(review.meshId);
    if(!geometryHash)reasons.push('Mesh-ID ist im aktuellen Inventar nicht vorhanden.');
    else if(geometryHash!==review.sourceGeometrySha256)reasons.push('Mesh-Geometrie-Fingerprint hat sich geändert.');
    return {review,status:reasons.length?'stale':'source-current',reasons};
  });
}

/** Finds missing or substituted snapshots for reviews that pin a snapshot digest. */
export function assessStudioDeformationSnapshotReferences(
  reviews: readonly StudioDeformationReview[],
  snapshots: readonly StudioDeformationSnapshot[],
): {reviewId:string;reason:string}[] {
  const issues:{reviewId:string;reason:string}[]=[];
  const byReview=new Map<string,StudioDeformationSnapshot[]>();
  for(const snapshot of snapshots){
    const entries=byReview.get(snapshot.reviewId)??[];
    entries.push(snapshot);byReview.set(snapshot.reviewId,entries);
  }
  for(const review of reviews){
    if(review.snapshotSha256===undefined)continue;
    const matches=byReview.get(review.id)??[];
    if(matches.length===0)issues.push({reviewId:review.id,reason:'Der im Review referenzierte Geometrie-Snapshot fehlt.'});
    else if(matches.length!==1)issues.push({reviewId:review.id,reason:'Der Review besitzt mehrere Geometrie-Snapshots mit derselben Review-ID.'});
    else if(matches[0]!.snapshotSha256!==review.snapshotSha256)issues.push({reviewId:review.id,reason:'Der Geometrie-Snapshot stimmt nicht mit dem im Review verankerten SHA-256-Hash überein.'});
  }
  return issues;
}
