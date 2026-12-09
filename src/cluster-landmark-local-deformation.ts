import type { LandmarkSurfaceResidualReport } from './cluster-landmark-surface-residual.ts';
import { fingerprintMeshGeometry } from './mesh-geometry-fingerprint.ts';
export interface LocalDeformationOptions { maxDisplacement: number; minimumConfidence?: number }
export interface LocalDeformationProposal {
 meshId:string; avatarId:string; formId:string; form:'animal'|'humanoid'; poseId:string;
 sourceAssetSha256:string; sourceImageSha256:string; sourceGeometrySha256:string;
 /** Exact unmodified source vertices retained for a future bounded historical snapshot. */
 sourcePositions:Array<[number,number,number]>;
 positions:Array<[number,number,number]>; displacements:Array<[number,number,number]>;
 anchorsUsed:number; anchorsIgnored:number; affectedVertexCount:number;
 maxDisplacement:number; configuredMaxDisplacement:number;
 topologyValidated:false; selfIntersectionChecked:false; sourceGeometryMutated:false; exportable:false;
}
type Point3=readonly [number,number,number];
function validPoint(v:Point3,label:string){if(!Array.isArray(v)||v.length!==3||!v.every(Number.isFinite))throw Error('Invalid '+label+' position.');}
/** Preview-only compact-support field from reviewed residuals outside tolerance. Never mutates or exports source geometry. */
export async function proposeLocalLandmarkDeformation(vertices:readonly Point3[],residual:LandmarkSurfaceResidualReport,options:LocalDeformationOptions):Promise<LocalDeformationProposal>{
 if(!Array.isArray(vertices)||!vertices.length||!Number.isFinite(options?.maxDisplacement)||options.maxDisplacement<=0||
 !residual||! /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(residual.meshId)||
 !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(residual.avatarId)||!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(residual.formId)||
 !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(residual.poseId)||!/^[a-f0-9]{64}$/.test(residual.sourceAssetSha256)||
 !/^[a-f0-9]{64}$/.test(residual.sourceImageSha256)||!['animal','humanoid'].includes(residual.form)||!Array.isArray(residual.rows))throw Error('Invalid local deformation input or provenance.');
 const minConfidence=options.minimumConfidence??0.5;
 if(!Number.isFinite(minConfidence)||minConfidence<0||minConfidence>1)throw Error('Minimum confidence must be between zero and one.');
 vertices.forEach((v,i)=>validPoint(v,'source vertex '+i));
 const outside=residual.rows.filter(r=>r.status==='outside-radius');
 const anchors=outside.filter(r=>r.reviewedSurfacePosition&&r.displacement&&Number.isFinite(r.toleranceRadius)&&r.toleranceRadius!>0&&Number.isFinite(r.confidence)&&r.confidence>=minConfidence);
 for(const a of anchors){validPoint(a.reviewedSurfacePosition!,'anchor');validPoint(a.displacement!,'anchor displacement');}
 const sourcePositions:Array<[number,number,number]>=vertices.map(v=>[v[0],v[1],v[2]]);
 const positions:Array<[number,number,number]>=[],displacements:Array<[number,number,number]>=[];
 let affected=0,maxSeen=0;
 for(const v of vertices){
  let sum=0,bx=0,by=0,bz=0;
  for(const a of anchors){
   const c=a.reviewedSurfacePosition!,radius=a.toleranceRadius!,t=Math.hypot(v[0]-c[0],v[1]-c[1],v[2]-c[2])/radius;
   if(t>=1)continue;
   const q=1-t,w=q**4*(4*t+1)*a.confidence;
   sum+=w;bx+=a.displacement![0]*w;by+=a.displacement![1]*w;bz+=a.displacement![2]*w;
  }
  let dx=0,dy=0,dz=0;
  if(sum>0){dx=bx/sum;dy=by/sum;dz=bz/sum;const mag=Math.hypot(dx,dy,dz);if(mag>options.maxDisplacement){const s=options.maxDisplacement/mag;dx*=s;dy*=s;dz*=s;}}
  const mag=Math.hypot(dx,dy,dz);if(mag>1e-12)affected++;maxSeen=Math.max(maxSeen,mag);
  displacements.push([dx,dy,dz]);positions.push([v[0]+dx,v[1]+dy,v[2]+dz]);
 }
 const fingerprintInput=new Float64Array(vertices.length*3);
 vertices.forEach((point,index)=>{fingerprintInput[index*3]=point[0];fingerprintInput[index*3+1]=point[1];fingerprintInput[index*3+2]=point[2];});
 const sourceGeometrySha256=await fingerprintMeshGeometry(fingerprintInput);
 return {meshId:residual.meshId,avatarId:residual.avatarId,formId:residual.formId,form:residual.form,poseId:residual.poseId,
 sourceAssetSha256:residual.sourceAssetSha256,sourceImageSha256:residual.sourceImageSha256,sourceGeometrySha256,sourcePositions,positions,displacements,
 anchorsUsed:anchors.length,anchorsIgnored:residual.rows.length-anchors.length,affectedVertexCount:affected,maxDisplacement:maxSeen,
 configuredMaxDisplacement:options.maxDisplacement,topologyValidated:false,selfIntersectionChecked:false,sourceGeometryMutated:false,exportable:false};
}