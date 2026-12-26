import type {WeightView} from './studio-weight-visibility.ts';
import {validCorrectiveShapes} from './studio-corrective-shapes.ts';
import {REVIEW_REASONS} from './studio-review.ts';
import {validateImageReferenceDocument} from './image-reference.ts';
import type {ImageReferenceDocument} from './image-reference.ts';
import type {ImageReferenceGenerationManifest} from './image-reference-crop.ts';
import {validateCluster2DSemanticCatalog} from './cluster-2d-classifier.ts';
import type {Cluster2DSemanticCatalog} from './cluster-2d-classifier.ts';
import {compareClusterCharacterForms} from './cluster-form-comparison.ts';
import {validateClusterManifest} from './cluster-architecture.ts';
import type {ClusterManifest} from './cluster-architecture.ts';
import type {SkinWeightClassificationReport} from './cluster-skin-anatomy.ts';
import type {ReviewReason} from './studio-review.ts';
import {validStudioFormModelPair} from './studio-form-model-pair.ts';
import type {StudioFormModelPair} from './studio-form-model-pair.ts';
export type Vec3 = [number, number, number];
export type Quat = [number, number, number, number];
/** Reserved pose channel; cannot collide with user point IDs. */
export const FIGURE_TRACK='$figure';
export const neutralFigure=():Transform=>({position:[0,0,0],rotation:[0,0,0,1]});
export interface Transform { position: Vec3; rotation: Quat; /** Uniform whole-figure scale only; absent means 1. */ scale?: number }
export interface ControlPoint {
  id: string; name: string; kind: 'bone' | 'surface'; bone?: number; mesh?: number;
  rest: Vec3; size: number; radius: number; bendLimit?: {min:number;max:number};
}
export interface Pose { id: string; name: string; seconds: number; values: Record<string, Transform>; review?: ReviewReason[] }
export interface StudioMove { id: string; name: string; loop: boolean; poses: string[] }
export const MAX_WEIGHT_TRANSFERS=1024;
export interface WeightRegion {center:Vec3;radius:number;view?:WeightView}
export function validWeightView(v:unknown):v is WeightView {if(!v||typeof v!=='object'||Array.isArray(v))return false;const x=v as Record<string,unknown>;return Object.keys(x).every(k=>k==='eye'||k==='projection'||k==='materials'||k==='alpha')&&(x.alpha===undefined||(x.alpha===true&&x.materials===true))&&(x.materials===undefined||x.materials===true)&&Array.isArray(x.eye)&&x.eye.length===3&&x.eye.every(n=>typeof n==='number'&&Number.isFinite(n)&&Math.abs(n)<=1000)&&Array.isArray(x.projection)&&x.projection.length===16&&x.projection.every(n=>typeof n==='number'&&Number.isFinite(n)&&Math.abs(n)<=1e6);}
export function validWeightRegion(value:unknown):value is WeightRegion {
 if(!value||typeof value!=='object'||Array.isArray(value))return false;const r=value as Record<string,unknown>;
 return Object.keys(r).every(k=>k==='center'||k==='radius'||k==='view')&&(r.view===undefined||validWeightView(r.view))&&Array.isArray(r.center)&&r.center.length===3&&r.center.every(v=>typeof v==='number'&&Number.isFinite(v)&&Math.abs(v)<=100)&&typeof r.radius==='number'&&Number.isFinite(r.radius)&&r.radius>=.005&&r.radius<=2;
}
export type BoneInsertion = ({child:number;ratio:number;parent?:never}|{parent:number;child?:never;ratio?:never}) & {afterDeletions?:number};
export interface StudioLandmarkSurfacePick {
  landmarkId: string;
  sourceImageSha256: string;
  avatarId: string;
  formId: string;
  viewId: string;
  poseId: string;
  meshId: string;
  triangleIndex: number;
  barycentric: readonly [number, number, number];
  partId: string;
  surfaceLayerId?: string | null;
  radiusLocal: number;
  confirmed: true;
}
export const MAX_STUDIO_LANDMARK_SURFACE_PICKS = 10000;
export function validStudioLandmarkSurfacePicks(value: unknown, sourceImageSha256?: string): value is StudioLandmarkSurfacePick[] {
  if (!Array.isArray(value) || value.length > MAX_STUDIO_LANDMARK_SURFACE_PICKS) return false;
  const ids = new Set<string>();
  const validId = (item: unknown): item is string => typeof item === 'string' && /^[a-z0-9][a-z0-9_-]{0,127}$/.test(item);
  return value.every((pick: unknown) => {
    if (!obj(pick) || Object.keys(pick).some(key => !['landmarkId','sourceImageSha256','avatarId','formId','viewId','poseId','meshId','triangleIndex','barycentric','partId','surfaceLayerId','radiusLocal','confirmed'].includes(key))) return false;
    const p = pick as Record<string, unknown>;
    if (!validId(p.landmarkId) || ids.has(p.landmarkId) ||
        typeof p.sourceImageSha256 !== 'string' || !/^[a-f0-9]{64}$/.test(p.sourceImageSha256) ||
        (sourceImageSha256 !== undefined && p.sourceImageSha256 !== sourceImageSha256) ||
        !validId(p.avatarId) || !validId(p.formId) || !validId(p.viewId) || !validId(p.poseId) ||
        !validId(p.meshId) || !validId(p.partId) ||
        (p.surfaceLayerId !== undefined && p.surfaceLayerId !== null && !validId(p.surfaceLayerId)) ||
        !Number.isSafeInteger(p.triangleIndex) || (p.triangleIndex as number) < 0 ||
        !Array.isArray(p.barycentric) || p.barycentric.length !== 3 ||
        !p.barycentric.every((n: unknown) => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 1) ||
        Math.abs(p.barycentric.reduce((sum: number, n: number) => sum + n, 0) - 1) > 1e-5 ||
        typeof p.radiusLocal !== 'number' || !Number.isFinite(p.radiusLocal) || p.radiusLocal <= 0 || p.radiusLocal > 10 ||
        p.confirmed !== true) return false;
    ids.add(p.landmarkId);
    return true;
  });
}

export interface StudioData {
  /** Explicit, reviewed 2D-to-3D mesh-surface correspondences. */
  landmarkSurfacePicks?: StudioLandmarkSurfacePick[];
  correctiveShapes?: import('./studio-corrective-shapes.ts').StudioCorrectiveShape[];
  poseCorrections?: boolean;
  weightTransfers?: {from:number;to:number;amount:number;after:number;region?:WeightRegion}[];
  boneReparents?: {bone:number;parent:number;after:number}[];
  boneDeletions?: number[];
  boneInsertions?: BoneInsertion[];
  points: ControlPoint[]; links: [string, string][]; boneRest: Transform[]; poses: Pose[]; moves: StudioMove[]; draft?: Record<string,Transform>;
}
export interface ClusterFormManifestPair {animal:ClusterManifest;humanoid:ClusterManifest}
export interface ClusterSkinAnatomyProposalPair {animal:SkinWeightClassificationReport;humanoid:SkinWeightClassificationReport}
/** Compact review-time measurements in model units; no vertex positions are persisted. */
export interface StudioDeformationMetrics {
  vertexCount:number;
  affectedVertexCount:number;
  maxDisplacement:number;
  meanDisplacement:number;
  rmsDisplacement:number;
}
/** Audit-only user decision for a topology-checked deformation proposal. Does not store or apply geometry. */
export interface StudioDeformationReview {
  id: string;
  avatarId: string;
  formId: string;
  form: 'animal'|'humanoid';
  poseId: string;
  meshId: string;
  sourceAssetSha256: string;
  sourceImageSha256: string;
  sourceGeometrySha256: string;
  proposalSha256: string;
  /** Optional for backward compatibility with earlier project files. */
  deformationMetrics?: StudioDeformationMetrics;
  /** Optional immutable pointer to a required geometry snapshot; absent in legacy reviews. */
  snapshotSha256?: string;
  decision: 'accepted'|'rejected';
  reviewer: 'user';
  reviewedAt: string;
}
export function validStudioDeformationReviews(value:unknown):value is StudioDeformationReview[] {
  if(!Array.isArray(value)||value.length>1024)return false;
  const ids=new Set<string>();
  const hash=(v:unknown)=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
  const reviewId=(v:unknown):v is string=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(v);
  return value.every(item=>{
    if(!obj(item)||Object.keys(item).some(k=>!['id','avatarId','formId','form','poseId','meshId','sourceAssetSha256','sourceImageSha256','sourceGeometrySha256','proposalSha256','deformationMetrics','snapshotSha256','decision','reviewer','reviewedAt'].includes(k)))return false;
    const r=item as Record<string,unknown>;
    const metrics=r.deformationMetrics;
    const validMetrics=metrics===undefined||obj(metrics)&&Object.keys(metrics).every(k=>['vertexCount','affectedVertexCount','maxDisplacement','meanDisplacement','rmsDisplacement'].includes(k))&&
      Number.isSafeInteger(metrics.vertexCount)&&Number(metrics.vertexCount)>=1&&Number(metrics.vertexCount)<=2_000_000&&
      Number.isSafeInteger(metrics.affectedVertexCount)&&Number(metrics.affectedVertexCount)>=0&&Number(metrics.affectedVertexCount)<=Number(metrics.vertexCount)&&
      ['maxDisplacement','meanDisplacement','rmsDisplacement'].every(k=>typeof metrics[k]==='number'&&Number.isFinite(metrics[k])&&Number(metrics[k])>=0&&Number(metrics[k])<=10000)&&
      Number(metrics.meanDisplacement)<=Number(metrics.rmsDisplacement)+1e-9&&Number(metrics.rmsDisplacement)<=Number(metrics.maxDisplacement)+1e-9;
    if((r.snapshotSha256!==undefined&&!hash(r.snapshotSha256))||!validMetrics||!reviewId(r.id)||ids.has(r.id)||!reviewId(r.avatarId)||!reviewId(r.formId)||!reviewId(r.poseId)||!reviewId(r.meshId)||
       !['animal','humanoid'].includes(String(r.form))||!hash(r.sourceAssetSha256)||!hash(r.sourceImageSha256)||!hash(r.sourceGeometrySha256)||!hash(r.proposalSha256)||
       !['accepted','rejected'].includes(String(r.decision))||r.reviewer!=='user'||typeof r.reviewedAt!=='string'||
       !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[.]\d{3}Z$/.test(r.reviewedAt)||!Number.isFinite(Date.parse(r.reviewedAt)))return false;
    ids.add(r.id);return true;
  });
}
/** Exact bounded base/proposed vertex positions retained for an audit decision. */
export interface StudioDeformationSnapshot {reviewId:string;avatarId:string;formId:string;form:'animal'|'humanoid';poseId:string;meshId:string;sourceAssetSha256:string;sourceImageSha256:string;sourceGeometrySha256:string;proposalSha256:string;snapshotSha256:string;vertexCount:number;sourcePositions:[number,number,number][];proposedPositions:[number,number,number][]}
export const MAX_STUDIO_DEFORMATION_SNAPSHOTS=32;
export const MAX_STUDIO_DEFORMATION_SNAPSHOT_VERTICES=50_000;
export const MAX_STUDIO_DEFORMATION_SNAPSHOT_BYTES=5_000_000;
export const MAX_STUDIO_DEFORMATION_SNAPSHOT_TOTAL_BYTES=10_000_000;
export function validStudioDeformationSnapshots(value:unknown,reviews:readonly StudioDeformationReview[]=[]):value is StudioDeformationSnapshot[]{
 if(!Array.isArray(value)||value.length>MAX_STUDIO_DEFORMATION_SNAPSHOTS)return false;const ids=new Set<string>();let totalBytes=0;const hash=(v:unknown)=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
 for(const item of value){if(!obj(item)||Object.keys(item).some(k=>!['reviewId','avatarId','formId','form','poseId','meshId','sourceAssetSha256','sourceImageSha256','sourceGeometrySha256','proposalSha256','snapshotSha256','vertexCount','sourcePositions','proposedPositions'].includes(k)))return false;
 const s=item as Record<string,unknown>,review=reviews.find(r=>r.id===s.reviewId);
 if(typeof s.reviewId!=='string'||ids.has(s.reviewId)||!review||s.avatarId!==review.avatarId||s.formId!==review.formId||s.form!==review.form||s.poseId!==review.poseId||s.meshId!==review.meshId||s.sourceAssetSha256!==review.sourceAssetSha256||s.sourceImageSha256!==review.sourceImageSha256||s.sourceGeometrySha256!==review.sourceGeometrySha256||s.proposalSha256!==review.proposalSha256||!hash(s.snapshotSha256)||(review.snapshotSha256!==undefined&&s.snapshotSha256!==review.snapshotSha256)||!Number.isSafeInteger(s.vertexCount)||Number(s.vertexCount)<1||Number(s.vertexCount)>MAX_STUDIO_DEFORMATION_SNAPSHOT_VERTICES||!Array.isArray(s.sourcePositions)||!Array.isArray(s.proposedPositions)||s.sourcePositions.length!==s.vertexCount||s.proposedPositions.length!==s.vertexCount)return false;
 for(const list of [s.sourcePositions,s.proposedPositions])for(const point of list)if(!Array.isArray(point)||point.length!==3||!point.every(n=>typeof n==='number'&&Number.isFinite(n)&&Math.abs(n)<=1_000_000))return false;
 const bytes=JSON.stringify(item).length;if(bytes>MAX_STUDIO_DEFORMATION_SNAPSHOT_BYTES)return false;totalBytes+=bytes;if(totalBytes>MAX_STUDIO_DEFORMATION_SNAPSHOT_TOTAL_BYTES)return false;ids.add(s.reviewId);
 }
 for(const review of reviews)if(review.snapshotSha256!==undefined&&!ids.has(review.id))return false;
 return true;
}
export interface StudioProject {
  format: 'pakachi-studio'; version: 1; model: string;
  avatar: { id: string; name: string; description: string; moves: {id:string;name:string;clip:string;loop:boolean}[]; defaultMove?: string; states?: Record<string,string> };
  studio: StudioData;
  /** Shared character-wide anatomy and surface taxonomy for both avatar forms. */
  semanticCatalog?: Cluster2DSemanticCatalog;
  /** Validated animal/work-form manifests; mesh identities remain form-local. */
  clusterFormManifests?: ClusterFormManifestPair;
  /** Unaccepted skin-weight anatomy proposals produced by the latest pair rigging run. */
  clusterSkinAnatomyProposals?: ClusterSkinAnatomyProposalPair;
  /** Confirmed source-image segmentation retained with the avatar project. */
  imageReference?: ImageReferenceDocument;
  /** Exact selected crop provenance used for the accepted generation. */
  generationReference?: ImageReferenceGenerationManifest;
  /** Persisted animal/work-form GLBs for the same character identity. */
  formModels?: StudioFormModelPair;
  /** Audit-only decisions; never applied as geometry or treated as export approval. */
  deformationReviews?: StudioDeformationReview[];
  deformationSnapshots?: StudioDeformationSnapshot[];
}
/** Copies audit-only review decisions when a Studio project is reconstructed. */
export function copyStudioDeformationReviews(project:Pick<StudioProject,'deformationReviews'|'deformationSnapshots'>):Pick<StudioProject,'deformationReviews'|'deformationSnapshots'>{
 return {...(project.deformationReviews?{deformationReviews:structuredClone(project.deformationReviews)}:{}),...(project.deformationSnapshots?{deformationSnapshots:structuredClone(project.deformationSnapshots)}:{})};
}
export const emptyStudio = (): StudioData => ({points:[],links:[],boneRest:[],poses:[],moves:[]});

function validImageReferenceDocument(value:unknown):value is ImageReferenceDocument {
 if(!obj(value)||value.format!=='pakachi-image-reference'||value.version!==1||!obj(value.source)||
    !Array.isArray(value.regions)||value.regions.length>2048||!Array.isArray(value.views)||value.views.length>512||
    !Array.isArray(value.forms)||value.forms.length>256||!Array.isArray(value.avatars)||value.avatars.length>128)return false;
 if(value.source.asset!==undefined){
  const asset=value.source.asset;
  if(!obj(asset)||!['image/png','image/jpeg'].includes(String(asset.mediaType))||typeof asset.data!=='string'||asset.data.length===0||asset.data.length>28_000_000||asset.data.length%4!==0||!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(asset.data))return false;
  const padding=asset.data.endsWith('==')?2:asset.data.endsWith('=')?1:0;
  if(asset.data.length/4*3-padding>20*1024*1024)return false;
 }
 for(const region of value.regions){
  if(!obj(region)||typeof region.id!=='string'||typeof region.label!=='string'||typeof region.kind!=='string'||typeof region.status!=='string'||!obj(region.geometry))return false;
  const geometry=region.geometry;
  if(geometry.type==='rectangle'){
   if(!['x','y','width','height'].every(key=>typeof geometry[key]==='number'))return false;
  }else if(geometry.type==='polygon'){
   if(!Array.isArray(geometry.points)||geometry.points.length>4096||!geometry.points.every(point=>obj(point)&&typeof point.x==='number'&&typeof point.y==='number'))return false;
  }else return false;
 }
 if(!value.views.every(view=>obj(view)&&typeof view.id==='string'&&typeof view.label==='string'&&Array.isArray(view.regionIds)&&view.regionIds.every(id=>typeof id==='string')))return false;
 if(!value.forms.every(form=>obj(form)&&typeof form.id==='string'&&typeof form.label==='string'&&Array.isArray(form.viewIds)&&form.viewIds.every(id=>typeof id==='string')))return false;
 if(!value.avatars.every(avatar=>obj(avatar)&&typeof avatar.id==='string'&&typeof avatar.label==='string'&&Array.isArray(avatar.formIds)&&avatar.formIds.every(id=>typeof id==='string')))return false;
 try{return validateImageReferenceDocument(value as unknown as ImageReferenceDocument).length===0;}catch{return false;}
}


function validGenerationReference(value:unknown,imageReference?:ImageReferenceDocument):value is ImageReferenceGenerationManifest {
 if(!obj(value)||value.format!=='pakachi-image-reference-generation'||value.version!==1||!obj(value.source)||!obj(value.selection))return false;
 const source=value.source,selection=value.selection,crop=selection.crop,mask=selection.mask;
 if(!/^[a-f0-9]{64}$/i.test(String(source.sha256))||!Number.isSafeInteger(source.width)||!Number.isSafeInteger(source.height)||Number(source.width)<=0||Number(source.height)<=0||Number(source.width)>100000||Number(source.height)>100000)return false;
 if(!id(selection.regionId)||!name(selection.label)||!['view','detail','avatar','form'].includes(String(selection.kind)))return false;
 for(const key of ['avatar','form','view']){const item=selection[key];if(!obj(item)||!id(item.id)||!name(item.label))return false;}
 if(!obj(crop)||!['x','y','width','height'].every(k=>Number.isSafeInteger(crop[k]))||Number(crop.x)<0||Number(crop.y)<0||Number(crop.width)<=0||Number(crop.height)<=0||Number(crop.x)+Number(crop.width)>Number(source.width)||Number(crop.y)+Number(crop.height)>Number(source.height)||!/^([a-f0-9]{64})$/i.test(String(crop.sha256)))return false;
 if(!obj(mask)||!['rectangle','polygon'].includes(String(mask.type))||!Number.isInteger(mask.vertices)||Number(mask.vertices)<3||Number(mask.vertices)>4096||!Number.isInteger(mask.holes)||Number(mask.holes)<0||Number(mask.holes)>256||mask.type==='rectangle'&&(mask.vertices!==4||mask.holes!==0))return false;
 if(imageReference){
  const selectedView=selection.view as Record<string,unknown>,selectedForm=selection.form as Record<string,unknown>,selectedAvatar=selection.avatar as Record<string,unknown>;
  if(source.sha256!==imageReference.source.sha256||source.width!==imageReference.source.width||source.height!==imageReference.source.height)return false;
  const region=imageReference.regions.find(item=>item.id===selection.regionId);
  const view=imageReference.views.find(item=>item.id===selectedView.id),form=imageReference.forms.find(item=>item.id===selectedForm.id),avatar=imageReference.avatars.find(item=>item.id===selectedAvatar.id);
  if(!region||region.label!==selection.label||region.kind!==selection.kind||region.status!=='confirmed'||!view||view.label!==selectedView.label||!view.regionIds.includes(region.id)||!form||form.label!==selectedForm.label||!form.viewIds.includes(view.id)||!avatar||avatar.label!==selectedAvatar.label||!avatar.formIds.includes(form.id))return false;
 }
 return true;
}

const obj = (v: unknown): v is Record<string,unknown> => !!v && typeof v==='object' && !Array.isArray(v);
const name = (v: unknown): v is string => typeof v==='string' && v.trim().length>0 && v.length<=100;
const id = (v: unknown): v is string => name(v) && /^[a-z0-9][a-z0-9_-]*$/.test(v);
const finite = (v: unknown): v is number => typeof v==='number' && Number.isFinite(v) && Math.abs(v)<=10000;
const vector = (v:unknown,n:number) => Array.isArray(v) && v.length===n && v.every(finite);
export function validBendLimit(v:unknown):v is {min:number;max:number}{return obj(v)&&Object.keys(v).every(k=>k==='min'||k==='max')&&typeof v.min==='number'&&typeof v.max==='number'&&Number.isFinite(v.min)&&Number.isFinite(v.max)&&v.min>=0&&v.max<=175&&v.min<=v.max;}
export const validFigureScale = (v:unknown):v is number => typeof v==='number' && Number.isFinite(v) && v>=.1 && v<=5;
const transform = (v:unknown,figure=false) => obj(v) && (v.scale===undefined || figure && validFigureScale(v.scale)) && vector(v.position,3) && vector(v.rotation,4) && Math.abs((v.rotation as number[]).reduce((s,x)=>s+x*x,0)-1)<.01;
function require(condition:unknown, message='Ungültige Studio-Projektdatei.'): asserts condition { if(!condition) throw new Error(message); }
function validClusterSkinAnatomyProposalPair(value:unknown,catalog:Cluster2DSemanticCatalog):value is ClusterSkinAnatomyProposalPair {
 if(!obj(value)||Object.keys(value).length!==2||!('animal' in value)||!('humanoid' in value))return false;
 for(const form of ['animal','humanoid'] as const){
  const report=value[form];
  if(!obj(report)||!obj(report.manifest)||report.manifest.form!==form||report.manifest.algorithmId!=='skin-weight-anatomy'||
     !Number.isSafeInteger(report.classified)||!Number.isSafeInteger(report.ambiguous)||!Number.isSafeInteger(report.unmapped)||
     Number(report.classified)<0||Number(report.ambiguous)<0||Number(report.unmapped)<0)return false;
  if(JSON.stringify(report).length>20_000_000||validateClusterManifest(report.manifest).length)return false;
  const manifest=report.manifest as unknown as ClusterManifest;
  if(manifest.parts.length!==catalog.parts.length||manifest.parts.some(part=>!catalog.parts.some(item=>item.id===part.id))||
     manifest.layers.length!==catalog.surfaceLayers.length||manifest.layers.some(layer=>!catalog.surfaceLayers.some(item=>item.id===layer.id)))return false;
  if(Number(report.classified)+Number(report.ambiguous)+Number(report.unmapped)>manifest.assignments.length)return false;
 }
 return true;
}

export function validClusterFormManifestPair(value:unknown,catalog:Cluster2DSemanticCatalog):value is ClusterFormManifestPair {
 if(!obj(value)||Object.keys(value).length!==2||!('animal' in value)||!('humanoid' in value))return false;
 try {
  const animal=value.animal as ClusterManifest,humanoid=value.humanoid as ClusterManifest;
  if(JSON.stringify(animal).length>20_000_000||JSON.stringify(humanoid).length>20_000_000)return false;
  compareClusterCharacterForms(catalog,animal,humanoid);
  return true;
 } catch{return false;}
}
export function parseProject(input: unknown): StudioProject {
  require(obj(input) && input.format==='pakachi-studio' && input.version===1,'Unbekanntes Studio-Projektformat.');
  require(input.imageReference===undefined||validImageReferenceDocument(input.imageReference),'Ungültige oder beschädigte Bildreferenzdaten.');
  require(input.deformationReviews===undefined||validStudioDeformationReviews(input.deformationReviews),'Ungültige oder doppelte Landmarken-Deformations-Review-Evidenz.');
  require(validStudioDeformationSnapshots(input.deformationSnapshots===undefined?[]:input.deformationSnapshots,(input.deformationReviews??[]) as StudioDeformationReview[]),'Ungültige, verwaiste, fehlende oder übergroße Deformations-Geometrie-Snapshots.');
  require(input.semanticCatalog===undefined||validateCluster2DSemanticCatalog(input.semanticCatalog).length===0,'Ungültiger gemeinsamer Anatomie- und Oberflächenkatalog.');
  require(input.clusterFormManifests===undefined||input.semanticCatalog!==undefined&&validClusterFormManifestPair(input.clusterFormManifests,input.semanticCatalog as Cluster2DSemanticCatalog),'Ungültiges oder nicht zum gemeinsamen Charakterkatalog passendes Tier-/Arbeitsform-Paar.');
  require(input.clusterSkinAnatomyProposals===undefined||input.semanticCatalog!==undefined&&validClusterSkinAnatomyProposalPair(input.clusterSkinAnatomyProposals,input.semanticCatalog as Cluster2DSemanticCatalog),'Ungültige oder nicht zum Charakterkatalog passende Skin-Weight-Vorschläge.');
  require(input.generationReference===undefined||validGenerationReference(input.generationReference,input.imageReference as ImageReferenceDocument|undefined),'Ungültige Generierungsherkunft.');
  require(input.formModels===undefined||validStudioFormModelPair(input.formModels,(input.avatar as Record<string,unknown>|undefined)?.id as string,input.model as string),'Ungültiges Tier-/Arbeitsform-Modellpaar oder aktives Modell passt nicht.');
  if(input.formModels!==undefined){const pair=input.formModels as StudioFormModelPair;for(const asset of [pair.animal,pair.humanoid])require(validGenerationReference(asset.generationReference,input.imageReference as ImageReferenceDocument|undefined)&&asset.generationReference.selection.avatar.id===pair.avatarId&&asset.generationReference.selection.form.id===asset.formId,'Form-Modell besitzt keine passende bestätigte Bildreferenz.');}
  require(typeof input.model==='string' && input.model.length>0 && input.model.length<=70_000_000 && input.model.length%4===0 && /^[A-Za-z0-9+/]*={0,2}$/.test(input.model),'Modelldaten fehlen oder sind ungültig.');
  const a=input.avatar; require(obj(a) && id(a.id) && name(a.name) && typeof a.description==='string' && a.description.length<=1000 && Array.isArray(a.moves) && a.moves.length<=512);
  const moveIds=new Set<string>();
  for(const m of a.moves) { require(obj(m) && id(m.id) && !moveIds.has(m.id) && name(m.name) && name(m.clip) && typeof m.loop==='boolean'); moveIds.add(m.id); }
  require(a.defaultMove===undefined || moveIds.has(a.defaultMove as string));
  if(a.states!==undefined) {require(obj(a.states));for(const [key,value] of Object.entries(a.states))require(['idle','talking','thinking','working','waiting','review','error','sleeping'].includes(key) && moveIds.has(value as string));}
  const d=input.studio; require(obj(d) && Array.isArray(d.points) && d.points.length<=256 && Array.isArray(d.links) && d.links.length<=2048 && Array.isArray(d.boneRest) && d.boneRest.length<=512 && d.boneRest.every(v=>transform(v)) && Array.isArray(d.poses) && d.poses.length<=100 && Array.isArray(d.moves) && d.moves.length<=100);
  if(input.formModels!==undefined){const pair=input.formModels as StudioFormModelPair,activeStudio=pair[pair.activeForm].studio;require(activeStudio===undefined||JSON.stringify(activeStudio)===JSON.stringify(d),'Studio-Daten stimmen nicht mit dem aktiven Formslot überein.');}
  require(validCorrectiveShapes(d.correctiveShapes),'Ungültige geometrische Hautkorrekturen.');
  require(d.landmarkSurfacePicks===undefined || validStudioLandmarkSurfacePicks(d.landmarkSurfacePicks, (input.imageReference as ImageReferenceDocument|undefined)?.source.sha256), 'Ungültige oder nicht zur Bildreferenz passende 2D/3D-Landmarken.');
  if(d.boneInsertions!==undefined){
    require(Array.isArray(d.boneInsertions)&&d.boneInsertions.length<=64&&d.boneRest.length<=256,'Ungültige Knochenänderungen.');
    const count=d.boneRest.length-d.boneInsertions.length;require(count>0);
    d.boneInsertions.forEach((e,i)=>{
      require(obj(e),'Ungültiger neuer Knochen.');
      const branch=e.parent!==undefined,index=branch?e.parent:e.child;
      require(Object.keys(e).every(k=>(branch?['parent','afterDeletions']:['child','ratio','afterDeletions']).includes(k))&&Number.isInteger(index)&&(index as number)>=0&&(index as number)<count+i&&(branch||typeof e.ratio==='number'&&Number.isFinite(e.ratio)&&e.ratio>=.1&&e.ratio<=.9),'Ungültiger neuer Knochen.');
    });
  }
  if(d.boneDeletions!==undefined)require(Array.isArray(d.boneDeletions)&&d.boneDeletions.length<=256&&new Set(d.boneDeletions).size===d.boneDeletions.length&&d.boneDeletions.every(i=>Number.isInteger(i)&&i>=0&&i<(d.boneRest as unknown[]).length),'Ungültige Knochenlöschungen.');
  let stage=0;
  for(const e of (d.boneInsertions??[]) as {afterDeletions?:number}[]){const next=e.afterDeletions??0;require(Number.isInteger(next)&&next>=stage&&next<=((d.boneDeletions as number[]|undefined)?.length??0),'Ungültige Reihenfolge der Knochenänderungen.');stage=next;}
  require(d.poseCorrections===undefined||typeof d.poseCorrections==='boolean','Ungültige Einstellung für Hautkorrekturen.');
  if(d.weightTransfers!==undefined){
    require(Array.isArray(d.weightTransfers)&&d.weightTransfers.length<=MAX_WEIGHT_TRANSFERS,'Zu viele Hautgewichtsübertragungen.');let previous=0;
    const total=((d.boneInsertions as unknown[]|undefined)?.length??0)+((d.boneDeletions as unknown[]|undefined)?.length??0);
    for(const e of d.weightTransfers){require(obj(e)&&Object.keys(e).every(k=>['from','to','amount','after','region'].includes(k))&&Number.isInteger(e.from)&&Number.isInteger(e.to)&&(e.from as number)>=0&&(e.to as number)>=0&&(e.from as number)<d.boneRest.length&&(e.to as number)<d.boneRest.length&&e.from!==e.to&&(e.region===undefined||validWeightRegion(e.region))&&typeof e.amount==='number'&&Number.isFinite(e.amount)&&e.amount>0&&e.amount<=1&&Number.isInteger(e.after)&&(e.after as number)>=previous&&(e.after as number)<=total,'Ungültige Hautgewichtsübertragung.');previous=e.after as number;}
  }
  if(d.boneReparents!==undefined){
    require(Array.isArray(d.boneReparents)&&d.boneReparents.length<=256,'Ungültige Knochenzuordnungen.');
    let previous=0;const total=((d.boneInsertions as unknown[]|undefined)?.length??0)+((d.boneDeletions as unknown[]|undefined)?.length??0);
    for(const e of d.boneReparents){require(obj(e)&&Object.keys(e).every(k=>['bone','parent','after'].includes(k))&&Number.isInteger(e.bone)&&Number.isInteger(e.parent)&&(e.bone as number)>=0&&(e.parent as number)>=0&&(e.bone as number)<d.boneRest.length&&(e.parent as number)<d.boneRest.length&&e.bone!==e.parent&&Number.isInteger(e.after)&&(e.after as number)>=previous&&(e.after as number)<=total,'Ungültige Knochenzuordnung.');previous=e.after as number;}
  }
  const ids=new Set<string>(), bones=new Set<number>();
  for(const p of d.points) {
    require(obj(p) && id(p.id) && !ids.has(p.id) && name(p.name) && ['bone','surface'].includes(p.kind as string) && vector(p.rest,3) && finite(p.size) && p.size>=.003 && p.size<=.15 && finite(p.radius) && p.radius>=.005 && p.radius<=2);
    require(p.bendLimit===undefined || p.kind==='bone'&&validBendLimit(p.bendLimit),'Ungültige IK-Beugegrenze.');
    if(p.kind==='bone') {require(Number.isInteger(p.bone) && (p.bone as number)>=0 && (p.bone as number)<d.boneRest.length && !bones.has(p.bone as number)&&!(d.boneDeletions as number[]|undefined)?.includes(p.bone as number));bones.add(p.bone as number);}
    else require(p.mesh===undefined || Number.isInteger(p.mesh) && (p.mesh as number)>=0 && (p.mesh as number)<2048);
    ids.add(p.id);
  }
  const valuesValid=(values:unknown)=>{if(!obj(values))return false;const keys=Object.keys(values);return keys.length===ids.size+(FIGURE_TRACK in values?1:0)&&keys.every(key=>key===FIGURE_TRACK ? transform(values[key],true) : ids.has(key)&&transform(values[key]));};
  if(d.draft!==undefined)require(valuesValid(d.draft));
  const links=new Set<string>();
  for(const l of d.links) {require(Array.isArray(l) && l.length===2 && l[0]!==l[1] && ids.has(l[0]) && ids.has(l[1])); const k=[...l].sort().join('|');require(!links.has(k));links.add(k);}
  const poses=new Set<string>();
  for(const p of d.poses) {
    require(obj(p) && id(p.id) && !poses.has(p.id) && name(p.name) && finite(p.seconds) && p.seconds>=.1 && p.seconds<=30 && valuesValid(p.values));
    if(p.review!==undefined)require(Array.isArray(p.review)&&p.review.length<=REVIEW_REASONS.length&&new Set(p.review).size===p.review.length&&p.review.every(r=>REVIEW_REASONS.includes(r)),'Ungültige Posen-Prüfhinweise.');
    poses.add(p.id);
  }
  for(const m of d.moves) {require(obj(m) && id(m.id) && !moveIds.has(m.id) && name(m.name) && typeof m.loop==='boolean' && Array.isArray(m.poses) && m.poses.length>=2 && m.poses.length<=100 && m.poses.every(p=>poses.has(p))); moveIds.add(m.id);}
  return structuredClone(input) as unknown as StudioProject;
}
export function connectedPoints(data:StudioData, start:string):Set<string> {
  const result=new Set([start]); let changed=true;
  while(changed) {changed=false; for(const [a,b] of data.links) if(result.has(a)!==result.has(b)){result.add(a);result.add(b);changed=true;}}
  return result;
}
/** Bounded snapshots: one entry per gesture, not per pointer event. */
export class StudioHistory<T> {
  private past:T[]=[]; private future:T[]=[];
  push(value:T) {this.past.push(structuredClone(value));if(this.past.length>40)this.past.shift();this.future=[];}
  undo(current:T):T|undefined {const value=this.past.pop();if(value){this.future.push(structuredClone(current));return value;}}
  redo(current:T):T|undefined {const value=this.future.pop();if(value){this.past.push(structuredClone(current));return value;}}
  get canUndo(){return !!this.past.length;} get canRedo(){return !!this.future.length;}
}
