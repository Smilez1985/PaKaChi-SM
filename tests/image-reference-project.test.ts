import {test} from 'node:test';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {parseProject,copyStudioDeformationReviews,validStudioDeformationSnapshots} from '../src/studio-data.ts';
import type {StudioProject} from '../src/studio-data.ts';
import {verifyImageReferenceSourceAsset} from '../src/image-reference.ts';
import type {ImageReferenceDocument} from '../src/image-reference.ts';
import type {ImageReferenceGenerationManifest} from '../src/image-reference-crop.ts';
import {createPaKaChiSemanticCatalog} from '../src/cluster-2d-classifier.ts';

const reference:ImageReferenceDocument={
 format:'pakachi-image-reference',version:1,
 source:{sha256:'b'.repeat(64),width:640,height:480,asset:{mediaType:'image/png',data:'AQIDBA=='}},
 regions:[{id:'region-front',label:'Front view',kind:'view',status:'confirmed',geometry:{type:'polygon',points:[{x:20,y:30},{x:220,y:30},{x:220,y:330},{x:20,y:330}],holes:[[{x:70,y:90},{x:70,y:130},{x:110,y:130},{x:110,y:90}]]}}],
 views:[{id:'view-front',label:'Front',regionIds:['region-front']}],
 forms:[{id:'form-animal',label:'Animal form',viewIds:['view-front']}],
 avatars:[{id:'avatar-panda',label:'Panda',formIds:['form-animal']}],
 landmarks:[{id:'landmark-face',regionId:'region-front',partId:'head',surfaceLayerId:'fur',poseId:'front-neutral',x:120,y:140,radiusPx:50},{id:'landmark-body',regionId:'region-front',partId:'torso',surfaceLayerId:'fur',poseId:'front-neutral',x:180,y:260,radiusPx:35}],
};
const generationReference:ImageReferenceGenerationManifest={format:'pakachi-image-reference-generation',version:1,source:{sha256:'b'.repeat(64),width:640,height:480},selection:{regionId:'region-front',label:'Front view',kind:'view',avatar:{id:'avatar-panda',label:'Panda'},form:{id:'form-animal',label:'Animal form'},view:{id:'view-front',label:'Front'},crop:{x:20,y:30,width:200,height:300,sha256:'c'.repeat(64)},mask:{type:'polygon',vertices:4,holes:1}}};
const base:StudioProject={format:'pakachi-studio',version:1,model:'AAAA',avatar:{id:'panda',name:'Panda',description:'',moves:[]},studio:{points:[],links:[],boneRest:[],poses:[],moves:[]}};

test('project round-trip preserves source hash, regions and avatar/form/view hierarchy',()=>{
 const project={...base,imageReference:reference};
 const restored=parseProject(JSON.parse(JSON.stringify(project)));
 assert.deepEqual(restored,project);
});

test('embedded source asset is checked against image signature and SHA-256',async()=>{
 const bytes=Buffer.from([137,80,78,71,13,10,26,10]);
 const hash=createHash('sha256').update(bytes).digest('hex');
 const valid=structuredClone(reference);valid.source.sha256=hash;valid.source.asset={mediaType:'image/png',data:bytes.toString('base64')};
 assert.equal(await verifyImageReferenceSourceAsset(valid),true);
 const tampered=structuredClone(valid);tampered.source.asset!.data=Buffer.from('tampered').toString('base64');
 assert.equal(await verifyImageReferenceSourceAsset(tampered),false);
 const wrongType=structuredClone(valid);wrongType.source.asset!.mediaType='image/jpeg';
 assert.equal(await verifyImageReferenceSourceAsset(wrongType),false);
});

test('legacy metadata-only references remain loadable without an embedded source asset',()=>{
 const metadataOnly=structuredClone({...base,imageReference:reference});delete metadataOnly.imageReference!.source.asset;
 assert.deepEqual(parseProject(metadataOnly),metadataOnly);
});

test('project rejects malformed or oversized embedded source assets',()=>{
 const malformed=structuredClone({...base,imageReference:reference});malformed.imageReference!.source.asset!.data='not-base64';
 assert.throws(()=>parseProject(malformed),/Bildreferenzdaten/);
 const oversized=structuredClone({...base,imageReference:reference});oversized.imageReference!.source.asset!.data='A'.repeat(28_000_004);
 assert.throws(()=>parseProject(oversized),/Bildreferenzdaten/);
});

test('legacy projects without image-reference metadata remain valid',()=>{
 assert.deepEqual(parseProject(base),base);
});

test('project rejects invalid image-reference hashes, geometry and dangling hierarchy links',()=>{
 const badHash=structuredClone({...base,imageReference:reference});badHash.imageReference!.source.sha256='not-a-hash';
 assert.throws(()=>parseProject(badHash),/Bildreferenzdaten/);
 const badGeometry=structuredClone({...base,imageReference:reference});badGeometry.imageReference!.regions[0]!.geometry={type:'rectangle',x:600,y:30,width:100,height:300};
 assert.throws(()=>parseProject(badGeometry),/Bildreferenzdaten/);
 const dangling=structuredClone({...base,imageReference:reference});dangling.imageReference!.views[0]!.regionIds=['missing-region'];
 assert.throws(()=>parseProject(dangling),/Bildreferenzdaten/);
});


test('project round-trip preserves exact generation crop provenance',()=>{
 const project={...base,imageReference:reference,generationReference};
 const restored=parseProject(JSON.parse(JSON.stringify(project)));
 assert.deepEqual(restored.generationReference,generationReference);
});

test('project rejects generation provenance that does not match its source hierarchy',()=>{
 const mismatch=structuredClone({...base,imageReference:reference,generationReference});mismatch.generationReference!.selection.avatar.id='another-avatar';
 assert.throws(()=>parseProject(mismatch),/Generierungsherkunft/);
 const outside=structuredClone({...base,imageReference:reference,generationReference});outside.generationReference!.selection.crop.width=999;
 assert.throws(()=>parseProject(outside),/Generierungsherkunft/);
});

test('project round-trip preserves the shared character semantic catalog',()=>{
 const project={...base,semanticCatalog:createPaKaChiSemanticCatalog()};
 const restored=parseProject(JSON.parse(JSON.stringify(project)));
 assert.deepEqual(restored.semanticCatalog,project.semanticCatalog);
 assert.equal(restored.semanticCatalog?.parts.find(part=>part.id==='toes')?.parentPartId,'feet');
 assert.equal(restored.semanticCatalog?.parts.find(part=>part.id==='digits')?.parentPartId,'hands');
});

test('project rejects invalid shared semantic catalogs',()=>{
 const duplicate=structuredClone({...base,semanticCatalog:createPaKaChiSemanticCatalog()});
 duplicate.semanticCatalog!.parts.push({...duplicate.semanticCatalog!.parts[0]!});
 assert.throws(()=>parseProject(duplicate),/gemeinsamer Anatomie- und Oberflächenkatalog/);
 const cycle=structuredClone({...base,semanticCatalog:createPaKaChiSemanticCatalog()});
 cycle.semanticCatalog!.parts.find(part=>part.id==='body')!.parentPartId='head';
 assert.throws(()=>parseProject(cycle),/gemeinsamer Anatomie- und Oberflächenkatalog/);
});


test('project round-trip preserves pixel-bound silhouette, proportion, color and material observations',()=>{
 const observed=structuredClone(reference);
 observed.observations=[
  {id:'obs-silhouette',kind:'silhouette',regionId:'region-front',confidence:0.98},
  {id:'obs-proportion',kind:'proportion',regionId:'region-front',fromLandmarkId:'landmark-face',toLandmarkId:'landmark-body',ratio:1.25,confidence:0.8},
  {id:'obs-color',kind:'color-sample',regionId:'region-front',x:125,y:145,rgba:[12,34,56,255],radiusPx:3},
  {id:'obs-boundary',kind:'material-boundary',regionId:'region-front',points:[{x:80,y:100},{x:90,y:110},{x:105,y:120}]}
 ];
 const project={...base,imageReference:observed};
 assert.deepEqual(parseProject(JSON.parse(JSON.stringify(project))),project);
});

test('project rejects observations outside source pixels or with broken landmark references',()=>{
 const outside=structuredClone(reference);
 outside.observations=[{id:'obs-color',kind:'color-sample',regionId:'region-front',x:900,y:2,rgba:[0,0,0,255],radiusPx:2}];
 assert.throws(()=>parseProject({...base,imageReference:outside}),/Bildreferenzdaten/);
 const dangling=structuredClone(reference);
 dangling.observations=[{id:'obs-ratio',kind:'proportion',regionId:'region-front',fromLandmarkId:'missing',toLandmarkId:'landmark-face',ratio:1}];
 assert.throws(()=>parseProject({...base,imageReference:dangling}),/Bildreferenzdaten/);
});


test('project rejects a proportion observation that measures a landmark against itself',()=>{
 const same=structuredClone(reference);
 same.observations=[{id:'obs-self',kind:'proportion',regionId:'region-front',fromLandmarkId:'landmark-face',toLandmarkId:'landmark-face',ratio:1}];
 assert.throws(()=>parseProject({...base,imageReference:same}),/Bildreferenzdaten/);
});

const deformationReview = {
 id:'review-1',avatarId:'panda',formId:'form-animal',form:'animal' as const,poseId:'front-neutral',meshId:'mesh-head',
 sourceAssetSha256:'a'.repeat(64),sourceImageSha256:'b'.repeat(64),sourceGeometrySha256:'c'.repeat(64),proposalSha256:'d'.repeat(64),
 decision:'accepted' as const,reviewer:'user' as const,reviewedAt:'2026-12-05T21:00:00.000Z'
};
test('project round-trip preserves audit-only deformation review decisions',()=>{
 const project={...base,deformationReviews:[deformationReview]};
 assert.deepEqual(parseProject(JSON.parse(JSON.stringify(project))),project);
});
test('project rejects deformation review evidence with stale or malformed provenance',()=>{
 const wrongHash=structuredClone({...base,deformationReviews:[deformationReview]});wrongHash.deformationReviews![0]!.sourceGeometrySha256='stale';
 assert.throws(()=>parseProject(wrongHash),/Deformations-Review-Evidenz/);
 const wrongReviewer=structuredClone({...base,deformationReviews:[deformationReview]});(wrongReviewer.deformationReviews![0] as any).reviewer='automation';
 assert.throws(()=>parseProject(wrongReviewer),/Deformations-Review-Evidenz/);
 const invalidTime=structuredClone({...base,deformationReviews:[deformationReview]});invalidTime.deformationReviews![0]!.reviewedAt='yesterday';
 assert.throws(()=>parseProject(invalidTime),/Deformations-Review-Evidenz/);
});
test('project rejects duplicate deformation review ids and oversized review histories',()=>{
 const duplicate=structuredClone({...base,deformationReviews:[deformationReview,{...deformationReview,decision:'rejected'}]});
 assert.throws(()=>parseProject(duplicate),/Deformations-Review-Evidenz/);
 const oversized={...base,deformationReviews:Array.from({length:1025},(_,i)=>({...deformationReview,id:'review-'+i}))};
 assert.throws(()=>parseProject(oversized),/Deformations-Review-Evidenz/);
});

test('reconstructed Studio projects retain a detached copy of audit-only deformation reviews',()=>{
 const source:Pick<StudioProject,'deformationReviews'>={deformationReviews:[deformationReview]};
 const copied=copyStudioDeformationReviews(source);
 assert.deepEqual(copied,source);
 assert.notEqual(copied.deformationReviews,source.deformationReviews);
 assert.notEqual(copied.deformationReviews![0],source.deformationReviews![0]);
 copied.deformationReviews![0]!.decision='rejected';
 assert.equal(source.deformationReviews![0]!.decision,'accepted');
 assert.deepEqual(copyStudioDeformationReviews({}),{});
});

const deformationSnapshot={reviewId:'review-1',avatarId:'panda',formId:'form-animal',form:'animal' as const,poseId:'front-neutral',meshId:'mesh-head',sourceAssetSha256:'a'.repeat(64),sourceImageSha256:'b'.repeat(64),sourceGeometrySha256:'c'.repeat(64),proposalSha256:'d'.repeat(64),snapshotSha256:'e'.repeat(64),vertexCount:3,sourcePositions:[[0,0,0],[1,0,0],[2,0,0]] as [number,number,number][],proposedPositions:[[0,0,0],[1.1,0,0],[2,0,0]] as [number,number,number][]};
test('project round-trip preserves bounded geometry snapshots linked to audit reviews',()=>{
 const project={...base,deformationReviews:[deformationReview],deformationSnapshots:[deformationSnapshot]};assert.equal(validStudioDeformationSnapshots(project.deformationSnapshots,project.deformationReviews),true);assert.deepEqual(parseProject(JSON.parse(JSON.stringify(project))),project);
 assert.throws(()=>parseProject({...project,deformationSnapshots:[{...deformationSnapshot,reviewId:'missing'}]}),/Geometrie-Snapshots/);assert.throws(()=>parseProject({...project,deformationSnapshots:[{...deformationSnapshot,sourceGeometrySha256:'f'.repeat(64)}]}),/Geometrie-Snapshots/);
 const oversized={...deformationSnapshot,vertexCount:50001,sourcePositions:Array.from({length:50001},()=>[0,0,0]),proposedPositions:Array.from({length:50001},()=>[0,0,0])};assert.equal(validStudioDeformationSnapshots([oversized],[deformationReview]),false);
});
test('project import rejects a missing or substituted snapshot when a review pins its digest',()=>{
 const pinnedReview={...deformationReview,snapshotSha256:deformationSnapshot.snapshotSha256};
 assert.throws(()=>parseProject({...base,deformationReviews:[pinnedReview]}),/Geometrie-Snapshots/);
 const substituted={...deformationSnapshot,snapshotSha256:'f'.repeat(64)};
 assert.throws(()=>parseProject({...base,deformationReviews:[pinnedReview],deformationSnapshots:[substituted]}),/Geometrie-Snapshots/);
 const intact={...base,deformationReviews:[pinnedReview],deformationSnapshots:[deformationSnapshot]};
 assert.deepEqual(parseProject(intact),intact);
});
test('project reconstruction deep-copies both review records and geometry snapshots',()=>{const copied=copyStudioDeformationReviews({deformationReviews:[deformationReview],deformationSnapshots:[deformationSnapshot]});assert.deepEqual(copied.deformationSnapshots,[deformationSnapshot]);assert.notEqual(copied.deformationSnapshots![0],deformationSnapshot);});
