import {test,expect} from '@playwright/test';

test('Studio shows atomic calibration quality for both saved PaKaChi forms',async({page})=>{
 await page.route('**/',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><html><body><section id="panel"></section></body></html>'}));
 await page.goto('/');
 await page.evaluate(async()=>{
  const hash='a'.repeat(64),frame='pakachi-root';
  const doc={
   format:'pakachi-image-reference',version:1,
   source:{sha256:hash,width:1000,height:500},
   regions:[
    {id:'animal-front-region',label:'Tierform vorn',kind:'view',status:'confirmed',geometry:{type:'rectangle',x:0,y:0,width:400,height:500}},
    {id:'animal-side-region',label:'Tierform Seite',kind:'view',status:'confirmed',geometry:{type:'rectangle',x:500,y:0,width:400,height:500}},
    {id:'work-front-region',label:'Arbeitsform vorn',kind:'view',status:'confirmed',geometry:{type:'rectangle',x:0,y:0,width:400,height:500}},
    {id:'work-side-region',label:'Arbeitsform Seite',kind:'view',status:'confirmed',geometry:{type:'rectangle',x:500,y:0,width:400,height:500}},
   ],
   views:[
    {id:'animal-front',label:'Tierform Front',regionIds:['animal-front-region']},
    {id:'animal-side',label:'Tierform Seite',regionIds:['animal-side-region']},
    {id:'work-front',label:'Arbeitsform Front',regionIds:['work-front-region']},
    {id:'work-side',label:'Arbeitsform Seite',regionIds:['work-side-region']},
   ],
   forms:[
    {id:'animal-form',label:'Tierform',viewIds:['animal-front','animal-side']},
    {id:'work-form',label:'Arbeitsform',viewIds:['work-front','work-side']},
   ],
   avatars:[{id:'pakachi',label:'PaKaChi',formIds:['animal-form','work-form']}],
   landmarks:[
    {id:'animal-eye-front',correspondenceId:'animal-eye',regionId:'animal-front-region',partId:'head',poseId:'neutral',x:200,y:100,radiusPx:8},
    {id:'animal-eye-side',correspondenceId:'animal-eye',regionId:'animal-side-region',partId:'head',poseId:'neutral',x:600,y:100,radiusPx:8},
    {id:'work-eye-front',correspondenceId:'work-eye',regionId:'work-front-region',partId:'head',poseId:'neutral',x:200,y:100,radiusPx:8},
    {id:'work-eye-side',correspondenceId:'work-eye',regionId:'work-side-region',partId:'head',poseId:'neutral',x:600,y:100,radiusPx:8},
   ],
   cameraCalibrations:[
    {id:'animal-front-cal',sourceImageSha256:hash,avatarId:'pakachi',formId:'animal-form',poseId:'neutral',viewId:'animal-front',coordinateFrameId:frame,fx:1,fy:1,cx:.5,cy:.5,cameraToWorld:[1,0,0,0,0,1,0,0,0,0,1,0,-1,0,0,1]},
    {id:'animal-side-cal',sourceImageSha256:hash,avatarId:'pakachi',formId:'animal-form',poseId:'neutral',viewId:'animal-side',coordinateFrameId:frame,fx:.5,fy:1,cx:.8,cy:.5,cameraToWorld:[1,0,0,0,0,1,0,0,0,0,1,0,1,0,0,1]},
    {id:'work-front-cal',sourceImageSha256:hash,avatarId:'pakachi',formId:'work-form',poseId:'neutral',viewId:'work-front',coordinateFrameId:frame,fx:1,fy:1,cx:.5,cy:.5,cameraToWorld:[1,0,0,0,0,1,0,0,0,0,1,0,-1,0,0,1]},
   ],
  };
  const generationReference=(formId:string,viewId:string,regionId:string,label:string)=>({
   format:'pakachi-image-reference-generation',version:1,source:{sha256:hash,width:1000,height:500},
   selection:{regionId,label,kind:'view',avatar:{id:'pakachi',label:'PaKaChi'},form:{id:formId,label},view:{id:viewId,label},
    crop:{x:0,y:0,width:400,height:500,sha256:'b'.repeat(64)},mask:{type:'rectangle',vertices:4,holes:0}},
  });
  const pair={
   avatarId:'pakachi',activeForm:'animal',
   animal:{formId:'animal-form',label:'Tierform',model:'QUJD',generationReference:generationReference('animal-form','animal-front','animal-front-region','Tierform')},
   humanoid:{formId:'work-form',label:'Arbeitsform',model:'REVG',generationReference:generationReference('work-form','work-front','work-front-region','Arbeitsform')},
  };
  const panelUrl='/src/studio-form-calibration-pair-panel.ts';
  const coreUrl='/src/cluster-form-calibration-pair.ts';
  const {mountStudioFormCalibrationPairPanel}=await import(/* @vite-ignore */ panelUrl);
  const {createClusterFormCalibrationPairReport}=await import(/* @vite-ignore */ coreUrl);
  (window as any).__pairSelections=null;
  mountStudioFormCalibrationPairPanel(document.querySelector('#panel')!,doc,pair,async(animal:any,humanoid:any)=>{
   (window as any).__pairSelections={animal,humanoid};
   return createClusterFormCalibrationPairReport({
    animal:{document:doc,identity:animal},
    humanoid:{document:doc,identity:humanoid},
   });
  });
  const invalidPair=structuredClone(pair);
  invalidPair.animal.formId='wrong-saved-slot';
  const invalidPanel=document.createElement('section');invalidPanel.id='invalid-panel';document.body.append(invalidPanel);
  mountStudioFormCalibrationPairPanel(invalidPanel,doc,invalidPair,async()=>createClusterFormCalibrationPairReport({animal:{document:doc,identity:{} as any},humanoid:{document:doc,identity:{} as any}}));
 });
 await expect(page.locator('#panel').getByRole('heading',{name:'Tierform'})).toBeVisible();
 await expect(page.locator('#panel').getByRole('heading',{name:'Arbeitsform'})).toBeVisible();
 await expect(page.locator('#panel select').nth(0)).toHaveValue('neutral');
 await expect(page.locator('#panel select').nth(1)).toHaveValue('neutral');
 await expect(page.locator('#panel')).toContainText('Kalibrierte Landmarken-Ansichten: 2 / 2');
 await expect(page.locator('#panel')).toContainText('Kalibrierte Landmarken-Ansichten: 1 / 2 (50 %) · fehlende Kalibrierung: work-side');
 await page.getByRole('button',{name:'Kalibrierungsqualität beider Formen prüfen'}).click();
 await expect(page.locator('#panel')).toContainText('Landmarken gesamt: 2 · bereit: 1 · abgelehnt: 1 · Beobachtungen fehlen: 0');
 await expect(page.locator('#panel')).toContainText('Tierform · bereit: 1 · abgelehnt: 0 · Beobachtungen fehlen: 0');
 await expect(page.locator('#panel')).toContainText('Arbeitsform · bereit: 0 · abgelehnt: 1 · Beobachtungen fehlen: 0');
 await expect(page.locator('#panel tr[data-status="ready"]')).toHaveCount(1);
 await expect(page.locator('#panel tr[data-status="rejected"]')).toHaveCount(1);
 await expect(page.locator('#panel')).toContainText('Mindestens zwei kalibrierte Ansichten');
 await expect(page.locator('#panel')).toContainText('keine 3D-Punkte exportiert');
 await expect(page.locator('#invalid-panel')).toContainText('Modellslot-ID und Originalreferenz-Identität stimmen nicht überein');
 const selections=await page.evaluate(()=> (window as any).__pairSelections);
 expect(selections.animal).toMatchObject({avatarId:'pakachi',formId:'animal-form',poseId:'neutral',targetForm:'animal'});
 expect(selections.humanoid).toMatchObject({avatarId:'pakachi',formId:'work-form',poseId:'neutral',targetForm:'humanoid'});
});
