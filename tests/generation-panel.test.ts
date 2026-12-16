import {test} from 'node:test';
import type {TestContext} from 'node:test';
import assert from 'node:assert/strict';
import {Window} from 'happy-dom';
import {mountGenerationPanel} from '../src/generation-panel.ts';
import {validateGeneration} from '../src/generation-preview.ts';
import {saveProviderConfig} from '../src/ai-providers.ts';
import type {ProviderAdapter} from '../src/ai-providers.ts';
import {setProviderKey,lockProviderSession} from '../src/provider-credentials.ts';
import {glb} from './generation-fixture.mjs';
import {draftFigure} from './helpers/draft-rig-fixture.ts';
import {writeFigureGLB} from '../src/figure-glb.ts';
import {parseModel,disposeModel} from '../src/viewer.ts';
import type {prepareDraftRig} from '../src/draft-rig.ts';
import type {ImageReferenceDocument} from '../src/image-reference.ts';
import type {ImageReferenceGenerationManifest} from '../src/image-reference-crop.ts';
import type {Cluster2DSemanticCatalog} from '../src/cluster-2d-classifier.ts';
const bytes=Uint8Array.from(glb());
const referenceManifest:ImageReferenceGenerationManifest={format:'pakachi-image-reference-generation',version:1,source:{sha256:'a'.repeat(64),width:100,height:100},selection:{regionId:'region-front',label:'Front',kind:'view',avatar:{id:'avatar-panda',label:'Panda'},form:{id:'form-animal',label:'Animal'},view:{id:'view-front',label:'Front'},crop:{x:10,y:10,width:50,height:70,sha256:'b'.repeat(64)},mask:{type:'rectangle',vertices:4,holes:0}}};
const referenceDocument:ImageReferenceDocument={format:'pakachi-image-reference',version:1,source:{sha256:'a'.repeat(64),width:100,height:100},regions:[{id:'region-front',label:'Front',kind:'view',status:'confirmed',geometry:{type:'rectangle',x:10,y:10,width:50,height:70}},{id:'region-work',label:'Work',kind:'form',status:'confirmed',geometry:{type:'rectangle',x:55,y:10,width:40,height:70}}],views:[{id:'view-front',label:'Front',regionIds:['region-front']},{id:'view-work',label:'Work',regionIds:['region-work']}],forms:[{id:'form-animal',label:'Animal',viewIds:['view-front']},{id:'form-work',label:'Work',viewIds:['view-work']}],avatars:[{id:'avatar-panda',label:'Panda',formIds:['form-animal','form-work']}]};
const semanticCatalog:Cluster2DSemanticCatalog={schemaVersion:1,characterId:'pakachi',parts:[{id:'head',label:'Head',parentPartId:null}],surfaceLayers:[{id:'fur',label:'Fur',partId:null}]};
async function until(check:()=>boolean){for(let i=0;i<100;i++){if(check())return;await new Promise(r=>setTimeout(r,5));}assert.fail('UI did not settle');}
function fixture(t:TestContext,run?:ProviderAdapter['run'],fallback=false,prepareRig?:typeof prepareDraftRig,referenceReady:boolean|(()=>Promise<boolean>)=true){
 const w=new Window();Object.assign(globalThis,{window:w,document:w.document});
 const host=document.createElement('div');document.body.append(host);
 const profile={id:'gen',name:'Local',adapter:'custom-generation' as const,endpoint:'http://127.0.0.1:8766',model:'triposr'};
 saveProviderConfig({version:1,profiles:fallback?[profile,{...profile,id:'backup',name:'Backup'}]:[profile],fallbacks:{assistant:[],generation:fallback?['backup']:[],rigging:[]},assignments:{assistant:null,generation:'gen',rigging:null}},w.localStorage);setProviderKey(profile,'x'.repeat(48));if(fallback)setProviderKey({...profile,id:'backup'},'y'.repeat(48));
 let referenceChanged=()=>{},beforeAdopt:(()=>Promise<void>)|undefined,beforeSelectedPackage:(()=>Promise<void>)|undefined,beforeReference:(()=>Promise<void>)|undefined,beforePairPackage:(()=>Promise<void>)|undefined,beforePreview:(()=>Promise<void>)|undefined,adoptedReference:ImageReferenceDocument|undefined,adoptedGenerationReference:ImageReferenceGenerationManifest|undefined,adoptedSemanticCatalog:Cluster2DSemanticCatalog|undefined,restoredReference:ImageReferenceDocument|undefined,seenReference:ImageReferenceGenerationManifest|undefined;
 let target={session:'one',revision:1},calls=0,adoptions=0,cleanups=0,previewCalls=0,adopted:Uint8Array|undefined,pairAdoptionChangesTarget=false;
 const panel=mountGenerationPanel(host,{target:()=>target,semanticCatalog:()=>structuredClone(semanticCatalog),adopt:async(output,expected,valid,reference,generationReference,catalog)=>{await beforeAdopt?.();if(!valid()||expected.session!==target.session||expected.revision!==target.revision)return false;adopted=output;adoptedReference=reference;adoptedGenerationReference=generationReference;adoptedSemanticCatalog=catalog;adoptions++;return true;},adoptPair:async(outputs,expected,valid,reference,manifests,_forms,catalog)=>{await beforeAdopt?.();if(!valid()||expected.session!==target.session||expected.revision!==target.revision)return false;adopted=outputs[0];adoptedReference=reference;adoptedGenerationReference=manifests[0];adoptedSemanticCatalog=catalog;adoptions++;if(pairAdoptionChangesTarget)target={...target,revision:target.revision+1};return true;}},()=> 'de',w.localStorage,{
  adapter:(key,p)=>{assert.equal(key,(p.id==='backup'?'y':'x').repeat(48));return {id:'custom-generation',probe:async()=>({model:'triposr',capabilities:['image-to-3d']}),run:async request=>{calls++;seenReference=request.input.reference;return run?run(request):{kind:'model',bytes};}};
  },validate:validateGeneration,prepareRig,referenceEditor:(_host,_source,_language,changed,initial)=>{referenceChanged=changed;restoredReference=initial;return {ready:async()=>typeof referenceReady==='function'?referenceReady():referenceReady,selectedCrop:async()=>new File([new Uint8Array([1,2,3])],'region.png',{type:'image/png'}),selectedPackage:async()=>{await beforeSelectedPackage?.();return {crop:new File([new Uint8Array([1,2,3])],'region.png',{type:'image/png'}),manifest:structuredClone(referenceManifest)};},selectedFormPairPackage:async(_avatar,selections)=>{await beforePairPackage?.();return {plan:{format:'pakachi-image-reference-form-pair',version:1,source:{sha256:'a'.repeat(64),width:100,height:100},avatar:{id:'avatar-panda',label:'Panda'},forms:selections.map((selection,index)=>({region:{id:selection.regionId,label:index?'Work':'Front',kind:index?'form':'view'},form:{id:selection.formId,label:index?'Work':'Animal'},view:{id:index?'view-work':'view-front',label:index?'Work':'Front'},crop:{x:10,y:10,width:40,height:70}})) as any},crops:[new File([new Uint8Array([1,2,3])],'animal.png',{type:'image/png'}),new File([new Uint8Array([4,5,6])],'work.png',{type:'image/png'})],manifests:[structuredClone(referenceManifest),{...structuredClone(referenceManifest),selection:{...referenceManifest.selection,regionId:'region-work',form:{id:'form-work',label:'Work'},view:{id:'view-work',label:'Work'}}}]}},reference:async()=>{await beforeReference?.();return structuredClone(referenceDocument);},dispose(){}};},preview:async()=>{previewCalls++;await beforePreview?.();return ()=>{cleanups++;};},
 });
 t.after(()=>{panel.dispose();w.happyDOM.abort();});
 const button=(id:string)=>host.querySelector<HTMLButtonElement>('#generation-'+id)!;
 const choose=async()=>{panel.select(new File([new Uint8Array([137,80,78,71])],'panda.png',{type:'image/png'}));await new Promise(r=>setTimeout(r,0));};
 return {w,host,panel,button,choose,referenceChanged:()=>referenceChanged(),get restoredReference(){return restoredReference;},delayImport(fn:()=>Promise<void>){beforeAdopt=fn;},delaySelectedPackage(fn:()=>Promise<void>){beforeSelectedPackage=fn;},delayReference(fn:()=>Promise<void>){beforeReference=fn;},delayPairPackage(fn:()=>Promise<void>){beforePairPackage=fn;},delayPreview(fn:()=>Promise<void>){beforePreview=fn;},advanceRevisionOnPairAdoption(){pairAdoptionChangesTarget=true;},get calls(){return calls;},get adopted(){return adopted;},get adoptedReference(){return adoptedReference;},get adoptedGenerationReference(){return adoptedGenerationReference;},get adoptedSemanticCatalog(){return adoptedSemanticCatalog;},get seenReference(){return seenReference;},get adoptions(){return adoptions;},get cleanups(){return cleanups;},get previewCalls(){return previewCalls;},change(){target={...target,revision:target.revision+1};w.dispatchEvent(new w.Event('pakachi-sm:change'));}};
}
test('saved source reference restores its original hierarchy and embedded pixels into the editor',t=>{
 const f=fixture(t);const restored=structuredClone(referenceDocument);restored.source.asset={mediaType:'image/png',data:'iVBORw0KGgo='};
 assert.equal(f.panel.restoreReference(restored),true);assert.equal(f.restoredReference?.avatars[0]?.id,'avatar-panda');assert.equal(f.restoredReference?.source.asset?.data,'iVBORw0KGgo=');
});

test('image selection does not send; generated preview requires explicit acceptance and releases viewer',async t=>{
 const f=fixture(t);await f.choose();assert.equal(f.calls,0);f.button('start').click();await until(()=>!f.button('apply').hidden);
 assert.equal(f.calls,1);assert.equal(f.previewCalls,1);assert.equal(f.adoptions,0);f.button('apply').click();await until(()=>f.adoptions===1&&f.cleanups===1);assert.ok(f.button('apply').hidden);
});
test('late single-model preview is discarded after the project revision changes',async t=>{
 const f=fixture(t);let release!:()=>void;
 f.delayPreview(()=>new Promise<void>(resolve=>{release=resolve;}));
 await f.choose();f.button('start').click();await until(()=>f.previewCalls===1);
 f.change();release();await new Promise(r=>setTimeout(r,15));
 assert.equal(f.host.querySelector('.generation-panel > .generation-preview')?.hasAttribute('hidden'),true);
 assert.equal(f.button('apply').hasAttribute('hidden'),true);
 assert.equal(f.adoptions,0);
 assert.ok(f.host.textContent?.includes('Veraltete Vorschau verworfen'));
});


test('late single-model adoption stops when the project revision changes',async t=>{
 const f=fixture(t);let release!:()=>void;
 f.delayImport(()=>new Promise<void>(resolve=>{release=resolve;}));
 await f.choose();f.button('start').click();await until(()=>!f.button('apply').hidden);
 f.button('apply').click();await until(()=>!!release);
 f.change();release();await new Promise(r=>setTimeout(r,15));
 assert.equal(f.adoptions,0);
 assert.equal(f.host.querySelector('[role="status"]')?.textContent?.includes('Nicht übernommen'),false);
});


test('late single-model adoption failure cannot overwrite a changed project status',async t=>{
 const f=fixture(t);let rejectImport!:(error:Error)=>void;
 f.delayImport(()=>new Promise<void>((_resolve,reject)=>{rejectImport=reject;}));
 await f.choose();f.button('start').click();await until(()=>!f.button('apply').hidden);
 f.button('apply').click();await until(()=>!!rejectImport);
 f.change();rejectImport(new Error('stale import failed'));await new Promise(r=>setTimeout(r,15));
 assert.equal(f.adoptions,0);
 assert.equal(f.host.querySelector('[role="status"]')?.textContent?.includes('Übernahme fehlgeschlagen'),false);
});

test('generated model adoption carries the shared character semantic catalog',async t=>{
 const f=fixture(t);await f.choose();f.button('start').click();await until(()=>!f.button('apply').hidden);f.button('apply').click();await until(()=>f.adoptions===1);assert.deepEqual(f.adoptedSemanticCatalog,semanticCatalog);
});

test('manual project changes disable adoption; discarding releases preview without changing project',async t=>{
 const f=fixture(t);await f.choose();f.button('start').click();await until(()=>!f.button('apply').hidden);f.change();assert.ok(f.button('apply').disabled);f.button('apply').click();assert.equal(f.adoptions,0);f.button('discard').click();assert.equal(f.cleanups,1);
});
test('vault lock aborts active generation and ignores late backend output',async t=>{
 let complete!:(value:{kind:'model';bytes:Uint8Array})=>void,signal:AbortSignal|undefined;
 const f=fixture(t,async request=>{signal=request.signal;return new Promise(resolve=>{complete=resolve;});});await f.choose();f.button('start').click();await until(()=>!!signal);lockProviderSession();assert.ok(signal!.aborted);complete({kind:'model',bytes});await new Promise(r=>setTimeout(r,10));assert.equal(f.previewCalls,0);assert.equal(f.adoptions,0);assert.ok(f.button('apply').hidden);
});
test('late generation failure cannot overwrite a changed project status',async t=>{
 let rejectRun!:(error:Error)=>void;
 const f=fixture(t,()=>new Promise((_resolve,reject)=>{rejectRun=reject;}));
 await f.choose();f.button('start').click();await until(()=>!!rejectRun);
 f.change();const status=f.host.querySelector('[role="status"]')!.textContent;
 rejectRun(new Error('stale generation failed'));await new Promise(r=>setTimeout(r,20));
 assert.equal(f.host.querySelector('[role="status"]')!.textContent,status);
 assert.equal(f.adoptions,0);
 assert.ok(f.button('apply').hidden);
});

test('invalid image, service failure and invalid model do not expose an apply action',async t=>{
 const f=fixture(t,async()=>({kind:'model',bytes:new Uint8Array([1,2,3])}));f.panel.select(new File(['bad'],'bad.txt',{type:'text/plain'}));assert.ok(f.button('start').disabled);assert.equal(f.calls,0);
 await f.choose();f.button('start').click();await until(()=>f.host.textContent!.includes('fehlgeschlagen'));assert.ok(f.button('apply').hidden);assert.equal(f.previewCalls,0);assert.equal(f.adoptions,0);
});
test('provider configuration change discards preview; original source can be retried explicitly',async t=>{
 const f=fixture(t);await f.choose();f.button('start').click();await until(()=>!f.button('apply').hidden);f.w.dispatchEvent(new f.w.Event('pakachi-providers'));assert.equal(f.cleanups,1);assert.ok(f.button('apply').hidden);assert.equal(f.calls,1);assert.ok(!f.button('start').disabled);
});

test('locking while asynchronous import prepares invalidates its commit guard',async t=>{
 const f=fixture(t);let release!:()=>void;f.delayImport(()=>new Promise<void>(resolve=>{release=resolve;}));await f.choose();f.button('start').click();await until(()=>!f.button('apply').hidden);f.button('apply').click();await until(()=>!!release);lockProviderSession();release();await new Promise(r=>setTimeout(r,5));assert.equal(f.adoptions,0);assert.ok(f.button('apply').hidden);assert.equal(f.cleanups,1);
});

test('execution failure requires explicit next-provider click with its own credentials',async t=>{
 const seen:string[]=[];const f=fixture(t,async request=>{seen.push(request.profile.id);if(request.profile.id==='gen')throw Error('offline');return {kind:'model',bytes};},true);
 await f.choose();f.button('start').click();await until(()=>!f.button('retry').hidden&&!f.button('retry').disabled);
 assert.deepEqual(seen,['gen']);assert.equal(f.adoptions,0);f.button('retry').click();await until(()=>!f.button('apply').hidden);assert.deepEqual(seen,['gen','backup']);assert.ok(f.button('retry').hidden);
});
test('stale project disables retry and vault lock removes pending retry',async t=>{
 const f=fixture(t,async()=>{throw Error('offline');},true);await f.choose();f.button('start').click();await until(()=>!f.button('retry').hidden&&!f.button('retry').disabled);
 f.change();assert.ok(f.button('retry').disabled);f.button('retry').click();assert.equal(f.calls,1);lockProviderSession();assert.ok(f.button('retry').hidden);
});
class Reader{result:ArrayBuffer|null=null;onloadend:(()=>void)|null=null;readAsArrayBuffer(b:Blob){void b.arrayBuffer().then(v=>{this.result=v;this.onloadend?.();});}}
test('local skeleton preparation preserves the generator original and imports only the explicit preview',async t=>{
 Object.assign(globalThis,{FileReader:Reader,ProgressEvent:class extends Event{}});const source=new Uint8Array(await writeFigureGLB(draftFigure()));
 const f=fixture(t,async()=>({kind:'model',bytes:source}));await f.choose();f.button('start').click();await until(()=>!f.button('apply').hidden);
 f.button('rig').click();assert.ok(f.button('apply').disabled);await until(()=>f.host.textContent!.includes('21 Gelenke'));assert.equal(f.calls,1);assert.equal(f.adoptions,0);assert.equal(f.previewCalls,2);
 assert.ok(f.host.textContent!.includes('2 Standflächen erkannt'));
 f.button('original').click();await until(()=>f.host.textContent!.includes('Unveränderte Generatorausgabe'));assert.equal(f.calls,1);assert.ok(f.button('original').hidden);
 (f.host.querySelector('#generation-rig-template') as HTMLSelectElement).value='quadruped';(f.host.querySelector('#generation-rig-alignment') as HTMLSelectElement).value='bounds';f.button('rig').click();await until(()=>f.host.textContent!.includes('23 Gelenke'));assert.ok(f.host.textContent!.includes('Vorlage nach Gesamtmaßen gewählt'));
 f.button('apply').click();await until(()=>f.adoptions===1);const model=await parseModel(Uint8Array.from(f.adopted!).buffer);let bones=0;model.scene.traverse(n=>{if(n.type==='Bone')bones++;});assert.equal(bones,23);disposeModel(model.scene);assert.equal(f.calls,1);
});
test('failed skeleton preparation retains the raw preview and its original import bytes',async t=>{
 const f=fixture(t);await f.choose();f.button('start').click();await until(()=>!f.button('apply').hidden);f.button('rig').click();await until(()=>f.host.textContent!.includes('Skelettentwurf nicht vorbereitet'));
 assert.equal(f.cleanups,0);assert.equal(f.previewCalls,1);assert.equal(f.button('apply').disabled,false);f.button('apply').click();await until(()=>f.adoptions===1);assert.deepEqual(f.adopted,bytes);
});
test('cancellation during local skeleton preparation ignores late output and never imports it',async t=>{
 let complete!:(r:Awaited<ReturnType<typeof prepareDraftRig>>)=>void,observed:AbortSignal|undefined;
 const f=fixture(t,undefined,false,async(_bytes,template,signal)=>{observed=signal;return new Promise(resolve=>{complete=r=>resolve({...r,report:{...r.report,template}});});});
 await f.choose();f.button('start').click();await until(()=>!f.button('apply').hidden);f.button('rig').click();await until(()=>!!observed);f.button('cancel').click();assert.ok(observed!.aborted);
 complete({bytes,report:{template:'biped',bones:21,meshes:1,vertices:3,method:'proportional-template',review:'required'}});await new Promise(r=>setTimeout(r,15));assert.equal(f.adoptions,0);assert.equal(f.previewCalls,1);assert.ok(f.button('apply').hidden);
});

test('older readiness result cannot unlock a newer invalid reference state',async t=>{
 let resolveInitial!:(value:boolean)=>void,resolveLatest!:(value:boolean)=>void,calls=0;
 const f=fixture(t,undefined,false,undefined,()=>++calls===1?new Promise<boolean>(resolve=>{resolveInitial=resolve;}):new Promise<boolean>(resolve=>{resolveLatest=resolve;}));
 await f.choose();
 f.referenceChanged();
 resolveLatest(false);
 await new Promise(r=>setTimeout(r,5));
 resolveInitial(true);
 await new Promise(r=>setTimeout(r,5));
 assert.ok(f.button('start').disabled);
 assert.equal(f.calls,0);
});

test('late readiness from a replaced image editor cannot unlock the current image',async t=>{
 let releaseOld!:(value:boolean)=>void,editors=0;
 const f=fixture(t,undefined,false,undefined,()=>editors++===0?new Promise<boolean>(resolve=>{releaseOld=resolve;}):Promise.resolve(false));
 await f.choose();
 f.panel.select(new File([new Uint8Array([137,80,78,71,1])],'replacement.png',{type:'image/png'}));
 await new Promise(r=>setTimeout(r,5));
 releaseOld(true);
 await new Promise(r=>setTimeout(r,5));
 f.change();
 assert.ok(f.button('start').disabled);
 assert.equal(f.calls,0);
});

test('late crop selection from a replaced image editor cannot start generation',async t=>{
 let release!:(()=>void);
 const f=fixture(t);f.delaySelectedPackage(()=>new Promise<void>(resolve=>{release=resolve;}));
 await f.choose();f.button('start').click();await until(()=>!!release);
 await f.choose();release();await new Promise(r=>setTimeout(r,10));
 assert.equal(f.calls,0);assert.equal(f.adoptions,0);
});

test('generation stays locked until every image region is explicitly assigned and confirmed',async t=>{
 const f=fixture(t,undefined,false,undefined,false);await f.choose();await new Promise(r=>setTimeout(r,10));assert.ok(f.button('start').disabled);f.button('start').click();assert.equal(f.calls,0);assert.equal(f.adoptions,0);
});

test('accepted generation passes the confirmed image-reference hierarchy to the adoption bridge',async t=>{
 const f=fixture(t);await f.choose();f.button('start').click();await until(()=>!f.button('apply').hidden);f.button('apply').click();await until(()=>f.adoptions===1);
 assert.deepEqual(f.adoptedReference,referenceDocument);assert.deepEqual(f.adoptedGenerationReference,referenceManifest);assert.deepEqual(f.seenReference,referenceManifest);
});

test('explicitly prepares two distinct confirmed form crops without starting generation or importing either model',async t=>{
 const f=fixture(t);const originalCreate=URL.createObjectURL,originalRevoke=URL.revokeObjectURL;Object.defineProperty(URL,'createObjectURL',{configurable:true,value:()=> 'blob:pair-preview'});Object.defineProperty(URL,'revokeObjectURL',{configurable:true,value:()=>{}});t.after(()=>{Object.defineProperty(URL,'createObjectURL',{configurable:true,value:originalCreate});Object.defineProperty(URL,'revokeObjectURL',{configurable:true,value:originalRevoke});});await f.choose();
 const avatar=f.host.querySelector<HTMLSelectElement>('#generation-pair-avatar')!;
 const first=f.host.querySelector<HTMLSelectElement>('#generation-pair-first')!;
 const second=f.host.querySelector<HTMLSelectElement>('#generation-pair-second')!;
 const prepare=f.button('pair-prepare');
 await until(()=>avatar.value==='avatar-panda'&&first.options.length===2&&second.options.length===2);
 assert.equal(avatar.value,'avatar-panda');assert.equal(first.options.length,2);assert.equal(second.options.length,2);
 first.value=JSON.stringify(['form-animal','region-front']);second.value=JSON.stringify(['form-work','region-work']);first.dispatchEvent(new f.w.Event('change') as unknown as Event);second.dispatchEvent(new f.w.Event('change') as unknown as Event);
 prepare.click();await until(()=>f.host.querySelectorAll('.generation-form-pair-preview img').length===2);
 assert.match(f.host.querySelector('.generation-form-pair-preview')!.textContent??'',/Animal/);
 assert.match(f.host.querySelector('.generation-form-pair-preview')!.textContent??'',/Work/);
 assert.equal(f.calls,0);assert.equal(f.adoptions,0);
 f.button('pair-generate').click();await until(()=>f.host.querySelectorAll('.generation-form-pair-models .generation-preview').length===2);
 assert.equal(f.calls,2);assert.equal(f.previewCalls,2);assert.equal(f.adoptions,0);assert.equal(f.seenReference?.selection.form.id,'form-work');
 assert.match(f.host.querySelector('.generation-form-pair')!.textContent??'',/gemeinsam als ein Avatar-Projekt/);
});



test('late failed paired crop preparation cannot clear a replacement image preview',async t=>{
 const f=fixture(t);const originalCreate=URL.createObjectURL,originalRevoke=URL.revokeObjectURL;Object.defineProperty(URL,'createObjectURL',{configurable:true,value:()=> 'blob:pair-preview'});Object.defineProperty(URL,'revokeObjectURL',{configurable:true,value:()=>{}});t.after(()=>{Object.defineProperty(URL,'createObjectURL',{configurable:true,value:originalCreate});Object.defineProperty(URL,'revokeObjectURL',{configurable:true,value:originalRevoke});});
 await f.choose();const first=f.host.querySelector<HTMLSelectElement>('#generation-pair-first')!,second=f.host.querySelector<HTMLSelectElement>('#generation-pair-second')!;await until(()=>first.options.length===2&&second.options.length===2);
 first.value=JSON.stringify(['form-animal','region-front']);second.value=JSON.stringify(['form-work','region-work']);first.dispatchEvent(new f.w.Event('change') as unknown as Event);second.dispatchEvent(new f.w.Event('change') as unknown as Event);
 let rejectOld!:(error:Error)=>void,blockNext=true;f.delayPairPackage(()=>{if(blockNext){blockNext=false;return new Promise<void>((_resolve,reject)=>{rejectOld=reject;});}return Promise.resolve();});
 f.button('pair-prepare').click();await until(()=>!!rejectOld);
 await f.choose();const nextFirst=f.host.querySelector<HTMLSelectElement>('#generation-pair-first')!,nextSecond=f.host.querySelector<HTMLSelectElement>('#generation-pair-second')!;await until(()=>nextFirst.options.length===2&&nextSecond.options.length===2);
 nextFirst.value=JSON.stringify(['form-animal','region-front']);nextSecond.value=JSON.stringify(['form-work','region-work']);nextFirst.dispatchEvent(new f.w.Event('change') as unknown as Event);nextSecond.dispatchEvent(new f.w.Event('change') as unknown as Event);
 f.button('pair-prepare').click();await until(()=>f.host.querySelectorAll('.generation-form-pair-preview img').length===2);
 rejectOld(new Error('old editor failed'));await new Promise(r=>setTimeout(r,10));
 assert.equal(f.host.querySelectorAll('.generation-form-pair-preview img').length,2);
});

test('late paired adoption from a replaced image editor cannot import the previous form pair',async t=>{
 const f=fixture(t);const originalCreate=URL.createObjectURL,originalRevoke=URL.revokeObjectURL;Object.defineProperty(URL,'createObjectURL',{configurable:true,value:()=> 'blob:pair-preview'});Object.defineProperty(URL,'revokeObjectURL',{configurable:true,value:()=>{}});t.after(()=>{Object.defineProperty(URL,'createObjectURL',{configurable:true,value:originalCreate});Object.defineProperty(URL,'revokeObjectURL',{configurable:true,value:originalRevoke});});await f.choose();
 const first=f.host.querySelector<HTMLSelectElement>('#generation-pair-first')!,second=f.host.querySelector<HTMLSelectElement>('#generation-pair-second')!;
 await until(()=>first.options.length===2&&second.options.length===2);
 first.value=JSON.stringify(['form-animal','region-front']);second.value=JSON.stringify(['form-work','region-work']);first.dispatchEvent(new f.w.Event('change') as unknown as Event);second.dispatchEvent(new f.w.Event('change') as unknown as Event);
 f.button('pair-prepare').click();await until(()=>f.host.querySelectorAll('.generation-form-pair-preview img').length===2);
 f.button('pair-generate').click();await until(()=>!f.button('pair-adopt').hidden);
 let release!:(()=>void);f.delayReference(()=>new Promise<void>(resolve=>{release=resolve;}));
 f.button('pair-adopt').click();await until(()=>!!release);
 await f.choose();release();await new Promise(r=>setTimeout(r,10));
 assert.equal(f.adoptions,0);assert.ok(f.button('pair-adopt').hidden);
});

test('both generated form models require one explicit paired adoption action',async t=>{
 const f=fixture(t);const originalCreate=URL.createObjectURL,originalRevoke=URL.revokeObjectURL;Object.defineProperty(URL,'createObjectURL',{configurable:true,value:()=> 'blob:pair-preview'});Object.defineProperty(URL,'revokeObjectURL',{configurable:true,value:()=>{}});t.after(()=>{Object.defineProperty(URL,'createObjectURL',{configurable:true,value:originalCreate});Object.defineProperty(URL,'revokeObjectURL',{configurable:true,value:originalRevoke});});await f.choose();
 const first=f.host.querySelector<HTMLSelectElement>('#generation-pair-first')!,second=f.host.querySelector<HTMLSelectElement>('#generation-pair-second')!;
 await until(()=>first.options.length===2&&second.options.length===2);
 first.value=JSON.stringify(['form-animal','region-front']);second.value=JSON.stringify(['form-work','region-work']);first.dispatchEvent(new f.w.Event('change') as unknown as Event);second.dispatchEvent(new f.w.Event('change') as unknown as Event);
 f.button('pair-prepare').click();await until(()=>f.host.querySelectorAll('.generation-form-pair-preview img').length===2);
 f.button('pair-generate').click();await until(()=>!f.button('pair-adopt').hidden);
 assert.equal(f.adoptions,0);f.button('pair-adopt').click();await until(()=>f.adoptions===1);
 assert.deepEqual(f.adoptedReference,referenceDocument);assert.equal(f.adoptedGenerationReference?.selection.form.id,'form-animal');assert.equal(f.cleanups,2);assert.ok(f.button('pair-adopt').hidden);
});


test('successful paired adoption may replace the project revision and still finishes the UI',async t=>{
 const f=fixture(t);const originalCreate=URL.createObjectURL,originalRevoke=URL.revokeObjectURL;Object.defineProperty(URL,'createObjectURL',{configurable:true,value:()=> 'blob:pair-preview'});Object.defineProperty(URL,'revokeObjectURL',{configurable:true,value:()=>{}});t.after(()=>{Object.defineProperty(URL,'createObjectURL',{configurable:true,value:originalCreate});Object.defineProperty(URL,'revokeObjectURL',{configurable:true,value:originalRevoke});});await f.choose();
 const first=f.host.querySelector<HTMLSelectElement>('#generation-pair-first')!,second=f.host.querySelector<HTMLSelectElement>('#generation-pair-second')!;
 await until(()=>first.options.length===2&&second.options.length===2);
 first.value=JSON.stringify(['form-animal','region-front']);second.value=JSON.stringify(['form-work','region-work']);first.dispatchEvent(new f.w.Event('change') as unknown as Event);second.dispatchEvent(new f.w.Event('change') as unknown as Event);
 f.button('pair-prepare').click();await until(()=>f.host.querySelectorAll('.generation-form-pair-preview img').length===2);
 f.button('pair-generate').click();await until(()=>!f.button('pair-adopt').hidden);
 f.advanceRevisionOnPairAdoption();f.button('pair-adopt').click();await until(()=>f.adoptions===1);
 await until(()=>f.host.querySelector('#generation-pair-status')!.textContent!.includes('gemeinsam übernommen'));
 assert.equal(f.button('pair-adopt').hidden,true);assert.equal(f.button('pair-adopt').disabled,true);assert.equal(f.button('pair-prepare').disabled,false);
});

test('late failed paired-choice loading cannot hide replacement image choices',async t=>{
 const f=fixture(t);let rejectOld!:(error:Error)=>void,firstReference=true;
 f.delayReference(()=>{if(firstReference){firstReference=false;return new Promise<void>((_resolve,reject)=>{rejectOld=reject;});}return Promise.resolve();});
 await f.choose();await until(()=>!!rejectOld);
 await f.choose();const first=f.host.querySelector<HTMLSelectElement>('#generation-pair-first')!,second=f.host.querySelector<HTMLSelectElement>('#generation-pair-second')!;
 await until(()=>first.options.length===2&&second.options.length===2);
 rejectOld(new Error('old editor reference failed'));await new Promise(r=>setTimeout(r,10));
 assert.equal(f.host.querySelector('.generation-form-pair')!.hasAttribute('hidden'),false);
 assert.equal(first.options.length,2);assert.equal(second.options.length,2);
});


test('late paired generation failure cannot overwrite replacement image state',async t=>{
 const originalCreate=URL.createObjectURL,originalRevoke=URL.revokeObjectURL;Object.defineProperty(URL,'createObjectURL',{configurable:true,value:()=> 'blob:pair-preview'});Object.defineProperty(URL,'revokeObjectURL',{configurable:true,value:()=>{}});t.after(()=>{Object.defineProperty(URL,'createObjectURL',{configurable:true,value:originalCreate});Object.defineProperty(URL,'revokeObjectURL',{configurable:true,value:originalRevoke});});
 let rejectOld!:(error:Error)=>void;const f=fixture(t,async()=>new Promise((_resolve,reject)=>{rejectOld=reject;}));await f.choose();
 const first=f.host.querySelector<HTMLSelectElement>('#generation-pair-first')!,second=f.host.querySelector<HTMLSelectElement>('#generation-pair-second')!;await until(()=>first.options.length===2&&second.options.length===2);
 first.value=JSON.stringify(['form-animal','region-front']);second.value=JSON.stringify(['form-work','region-work']);first.dispatchEvent(new f.w.Event('change') as unknown as Event);second.dispatchEvent(new f.w.Event('change') as unknown as Event);
 f.button('pair-prepare').click();await until(()=>f.host.querySelectorAll('.generation-form-pair-preview img').length===2);f.button('pair-generate').click();await until(()=>!!rejectOld);
 await f.choose();await until(()=>f.host.querySelector<HTMLSelectElement>('#generation-pair-first')!.options.length===2);
 rejectOld(new Error('old generation failed'));await new Promise(r=>setTimeout(r,15));
 assert.equal(f.host.querySelector('.generation-form-pair')!.hasAttribute('hidden'),false);assert.equal(f.host.querySelector('.generation-form-pair-models')!.children.length,0);assert.equal(f.host.querySelector('.generation-form-pair')!.textContent?.includes('fehlgeschlagen'),false);
});


test('late paired crop preparation cannot publish a package after the project revision changes',async t=>{
 const f=fixture(t);let release!:()=>void;
 f.delayPairPackage(()=>new Promise<void>(resolve=>{release=resolve;}));
 await f.choose();
 const first=f.host.querySelector<HTMLSelectElement>('#generation-pair-first')!,second=f.host.querySelector<HTMLSelectElement>('#generation-pair-second')!;
 await until(()=>first.options.length===2&&second.options.length===2);
 first.value=JSON.stringify(['form-animal','region-front']);second.value=JSON.stringify(['form-work','region-work']);
 first.dispatchEvent(new f.w.Event('change') as unknown as Event);second.dispatchEvent(new f.w.Event('change') as unknown as Event);
 f.button('pair-prepare').click();await until(()=>!!release);
 f.change();release();await new Promise(r=>setTimeout(r,15));
 assert.equal(f.host.querySelectorAll('.generation-form-pair-preview img').length,0);
 assert.ok(f.button('pair-generate').disabled);
 assert.equal(f.adoptions,0);
});


test('late paired-choice failure cannot hide choices from a newer refresh of the same editor',async t=>{
 const f=fixture(t);let rejectOld!:(error:Error)=>void,firstReference=true;
 f.delayReference(()=>{if(firstReference){firstReference=false;return new Promise<void>((_resolve,reject)=>{rejectOld=reject;});}return Promise.resolve();});
 await f.choose();await until(()=>!!rejectOld);
 f.host.querySelector<HTMLSelectElement>('#generation-pair-avatar')!.dispatchEvent(new f.w.Event('change') as unknown as Event);
 const avatar=f.host.querySelector<HTMLSelectElement>('#generation-pair-avatar')!;
 await until(()=>avatar.options.length===1);
 rejectOld(new Error('older paired-choice refresh failed'));await new Promise(r=>setTimeout(r,15));
 assert.equal(f.host.querySelector('.generation-form-pair')!.hasAttribute('hidden'),false);
 assert.equal(avatar.options.length,1);
});

test('late rig preparation failure cannot overwrite a changed project status',async t=>{
 let rejectRig!:(error:Error)=>void;
 const f=fixture(t,undefined,false,()=>new Promise((_resolve,reject)=>{rejectRig=reject;}));
 await f.choose();f.button('start').click();await until(()=>!f.button('apply').hidden);
 f.button('rig').click();await until(()=>!!rejectRig);
 const status=f.host.querySelector<HTMLParagraphElement>('#generation-rig-status')!;
 const pendingStatus=status.textContent;
 f.change();rejectRig(new Error('old rig preparation failed'));await new Promise(r=>setTimeout(r,15));
 assert.equal(status.textContent,pendingStatus);
});

test('late paired generation failure cannot overwrite a changed project status',async t=>{
 const originalCreate=URL.createObjectURL,originalRevoke=URL.revokeObjectURL;Object.defineProperty(URL,'createObjectURL',{configurable:true,value:()=> 'blob:pair-preview'});Object.defineProperty(URL,'revokeObjectURL',{configurable:true,value:()=>{}});t.after(()=>{Object.defineProperty(URL,'createObjectURL',{configurable:true,value:originalCreate});Object.defineProperty(URL,'revokeObjectURL',{configurable:true,value:originalRevoke});});
 let rejectOld!:(error:Error)=>void;const f=fixture(t,async()=>new Promise((_resolve,reject)=>{rejectOld=reject;}));await f.choose();
 const first=f.host.querySelector<HTMLSelectElement>('#generation-pair-first')!,second=f.host.querySelector<HTMLSelectElement>('#generation-pair-second')!;await until(()=>first.options.length===2&&second.options.length===2);
 first.value=JSON.stringify(['form-animal','region-front']);second.value=JSON.stringify(['form-work','region-work']);first.dispatchEvent(new f.w.Event('change') as unknown as Event);second.dispatchEvent(new f.w.Event('change') as unknown as Event);
 f.button('pair-prepare').click();await until(()=>f.host.querySelectorAll('.generation-form-pair-preview img').length===2);f.button('pair-generate').click();await until(()=>!!rejectOld);
 const status=f.host.querySelector<HTMLParagraphElement>('#generation-pair-status')!,before=status.textContent;
 f.change();rejectOld(new Error('old paired job failed'));await new Promise(r=>setTimeout(r,15));
 assert.equal(status.textContent,before);assert.equal(f.adoptions,0);
});
