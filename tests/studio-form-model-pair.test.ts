import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validStudioFormModelAsset,validStudioFormModelPair,selectStudioForm} from '../src/studio-form-model-pair.ts';
import type {StudioFormModelPair} from '../src/studio-form-model-pair.ts';
import {parseProject,emptyStudio} from '../src/studio-data.ts';
const reference=(formId:string)=>({format:'pakachi-image-reference-generation',version:1,source:{sha256:'a'.repeat(64),width:100,height:100},selection:{regionId:'region-'+formId,label:'Region',kind:'form',avatar:{id:'avatar-1',label:'PaKaChi'},form:{id:formId,label:formId},view:{id:'view-1',label:'Front'},crop:{x:0,y:0,width:10,height:10,sha256:'b'.repeat(64)},mask:{type:'rectangle',vertices:4,holes:0}}});
const asset=(formId:string,model:string)=>({formId,label:formId,model,generationReference:reference(formId)});
const pair=()=>({avatarId:'avatar-1',activeForm:'animal' as const,animal:asset('animal-form','QUJD'),humanoid:asset('work-form','REVG')});
test('accepts two distinct persisted form assets bound to one avatar and active model',()=>{
 const value=pair();assert.equal(validStudioFormModelAsset(value.animal),true);assert.equal(validStudioFormModelPair(value,'avatar-1','QUJD'),true);
});
test('rejects partial, duplicated, cross-avatar and active-model-mismatched pairs',()=>{
 const value=pair();assert.equal(validStudioFormModelPair({...value,humanoid:undefined},'avatar-1','QUJD'),false);
 assert.equal(validStudioFormModelPair({...value,humanoid:asset('animal-form','REVG')},'avatar-1','QUJD'),false);
 assert.equal(validStudioFormModelPair(value,'another-avatar','QUJD'),false);
 assert.equal(validStudioFormModelPair(value,'avatar-1','REVG'),false);
});
test('keeps independent rig and pose data in each form asset',()=>{
 const base=pair();
 const animalStudio={points:[{id:'animal-root',name:'Root',kind:'bone',rest:[0,0,0],size:.1,radius:.1}],links:[],boneRest:[],poses:[],moves:[]};
 const humanoidStudio={points:[{id:'work-root',name:'Root',kind:'bone',rest:[0,1,0],size:.2,radius:.2}],links:[],boneRest:[],poses:[{id:'work-idle',name:'Idle',seconds:.1,values:{}}],moves:[]};
 const value={...base,animal:{...base.animal,studio:animalStudio},humanoid:{...base.humanoid,studio:humanoidStudio}};
 assert.equal(validStudioFormModelPair(value,'avatar-1','QUJD'),true);
 assert.notDeepEqual(value.animal.studio,value.humanoid.studio);
});
test('selects either form with its own immutable model, provenance and rig state',()=>{
 const base=pair();
 const animalStudio={points:[],links:[],boneRest:[],poses:[{id:'animal-pose',name:'Animal',seconds:.1,values:{}}],moves:[]};
 const workStudio={points:[],links:[],boneRest:[],poses:[{id:'work-pose',name:'Work',seconds:.1,values:{}}],moves:[]};
 const value={...base,animal:{...base.animal,studio:animalStudio},humanoid:{...base.humanoid,studio:workStudio}} as unknown as StudioFormModelPair;
 const selectedWork=selectStudioForm(value,'humanoid');
 assert.equal(selectedWork.model,'REVG');assert.equal(selectedWork.formModels.activeForm,'humanoid');
 assert.deepEqual(selectedWork.studio,workStudio);assert.equal(selectedWork.generationReference.selection.form.id,'work-form');
 assert.deepEqual(value.animal.studio,animalStudio);
 const selectedAnimal=selectStudioForm(value,'animal');
 assert.equal(selectedAnimal.model,'QUJD');assert.equal(selectedAnimal.formModels.activeForm,'animal');
 assert.deepEqual(selectedAnimal.studio,animalStudio);assert.equal(selectedAnimal.generationReference.selection.form.id,'animal-form');
 selectedWork.studio!.poses[0]!.name='mutated';
 assert.equal(value.humanoid.studio!.poses[0]!.name,'Work');
});
test('rejects malformed or oversized encoded model assets',()=>{
 for(const model of ['', 'not base64!', 'A'.repeat(70_000_001)])assert.equal(validStudioFormModelAsset(asset('animal-form',model)),false);
 assert.equal(validStudioFormModelAsset({...asset('animal-form','QUJD'),extra:true}),false);
});

test('StudioProject validates and round-trips both form GLBs with their exact confirmed source regions',()=>{
 const sourceHash='a'.repeat(64),cropHash='b'.repeat(64);
 const region=(id:string)=>({id,label:id,kind:'form',status:'confirmed',geometry:{type:'rectangle',x:0,y:0,width:10,height:10}});
 const referenceDocument={format:'pakachi-image-reference',version:1,source:{sha256:sourceHash,width:100,height:100},regions:[region('region-animal'),region('region-work')],views:[{id:'view-animal',label:'Animal view',regionIds:['region-animal']},{id:'view-work',label:'Work view',regionIds:['region-work']}],forms:[{id:'animal-form',label:'Animal',viewIds:['view-animal']},{id:'work-form',label:'Work',viewIds:['view-work']}],avatars:[{id:'avatar-1',label:'PaKaChi',formIds:['animal-form','work-form']}]};
 const manifest=(formId:string,regionId:string,viewId:string,label:string)=>({format:'pakachi-image-reference-generation',version:1,source:{sha256:sourceHash,width:100,height:100},selection:{regionId,label:regionId,kind:'form',avatar:{id:'avatar-1',label:'PaKaChi'},form:{id:formId,label},view:{id:viewId,label:label+' view'},crop:{x:0,y:0,width:10,height:10,sha256:cropHash},mask:{type:'rectangle',vertices:4,holes:0}}});
 const animal=asset('animal-form','QUJD'),humanoid=asset('work-form','REVG');
 animal.generationReference=manifest('animal-form','region-animal','view-animal','Animal') as any;
 humanoid.generationReference=manifest('work-form','region-work','view-work','Work') as any;
 const review={id:'review-animal',avatarId:'avatar-1',formId:'animal-form',form:'animal' as const,poseId:'front-neutral',meshId:'mesh-head',sourceAssetSha256:'c'.repeat(64),sourceImageSha256:sourceHash,sourceGeometrySha256:'d'.repeat(64),proposalSha256:'e'.repeat(64),snapshotSha256:'f'.repeat(64),decision:'accepted' as const,reviewer:'user' as const,reviewedAt:'2026-12-05T21:00:00.000Z'};
 const geometrySnapshot={reviewId:review.id,avatarId:review.avatarId,formId:review.formId,form:review.form,poseId:review.poseId,meshId:review.meshId,sourceAssetSha256:review.sourceAssetSha256,sourceImageSha256:review.sourceImageSha256,sourceGeometrySha256:review.sourceGeometrySha256,proposalSha256:review.proposalSha256,snapshotSha256:review.snapshotSha256!,vertexCount:1,sourcePositions:[[0,0,0]] as [number,number,number][],proposedPositions:[[0.1,0,0]] as [number,number,number][]};
 const project={format:'pakachi-studio' as const,version:1 as const,model:animal.model,avatar:{id:'avatar-1',name:'PaKaChi',description:'',moves:[]},studio:emptyStudio(),imageReference:referenceDocument,generationReference:animal.generationReference,formModels:{avatarId:'avatar-1',activeForm:'animal' as const,animal,humanoid},deformationReviews:[review],deformationSnapshots:[geometrySnapshot]};
 const parsed=parseProject(JSON.parse(JSON.stringify(project)));assert.deepEqual(parsed.formModels,project.formModels);assert.equal(parsed.formModels?.humanoid.formId,'work-form');
 const activeStudio={...emptyStudio(),poseCorrections:true};
 const animalWithRig={...animal,studio:activeStudio};
 const withActiveRig={...project,studio:activeStudio,formModels:{...project.formModels,animal:animalWithRig}};
 assert.deepEqual(parseProject(JSON.parse(JSON.stringify(withActiveRig))).formModels?.animal.studio,activeStudio);
 assert.throws(()=>parseProject({...withActiveRig,studio:emptyStudio()}),/aktiven Formslot/);
 const workRig={...emptyStudio(),poseCorrections:false};
 const selectedWork=selectStudioForm(withActiveRig.formModels! as unknown as StudioFormModelPair,'humanoid');
 const switched=parseProject(JSON.parse(JSON.stringify({...withActiveRig,model:selectedWork.model,studio:workRig,generationReference:selectedWork.generationReference,formModels:{...selectedWork.formModels,humanoid:{...selectedWork.formModels.humanoid,studio:workRig}}})));
 assert.equal(switched.formModels?.activeForm,'humanoid');assert.deepEqual(switched.studio,workRig);
 assert.deepEqual(switched.deformationReviews,withActiveRig.deformationReviews);assert.deepEqual(switched.deformationSnapshots,withActiveRig.deformationSnapshots);
 const selectedAnimal=selectStudioForm(switched.formModels!,'animal');
 const returned=parseProject(JSON.parse(JSON.stringify({...switched,model:selectedAnimal.model,studio:selectedAnimal.studio??emptyStudio(),generationReference:selectedAnimal.generationReference,formModels:selectedAnimal.formModels})));
 assert.equal(returned.formModels?.activeForm,'animal');assert.deepEqual(returned.deformationReviews,project.deformationReviews);assert.deepEqual(returned.deformationSnapshots,project.deformationSnapshots);
 assert.throws(()=>parseProject({...project,model:humanoid.model}),/Tier-\/Arbeitsform-Modellpaar/);
 const mismatched={...project,formModels:{...project.formModels,humanoid:{...humanoid,generationReference:manifest('animal-form','region-animal','view-animal','Animal')}}};
 assert.throws(()=>parseProject(mismatched),/bestätigte Bildreferenz/);
});
