import {test,expect} from '@playwright/test';

test('paired Studio panel binds each canonical form to its own saved reference and calibration',async({page})=>{
 await page.route('**/',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><html><body><section id="panel"></section></body></html>'}));
 await page.goto('/');
 await page.evaluate(async()=>{
  const hash='c'.repeat(64),frame='pakachi-root';
  const doc={
   format:'pakachi-image-reference',version:1,
   source:{sha256:hash,width:100,height:100},
   regions:[
    {id:'animal-region',label:'Tierform',kind:'form',status:'confirmed',geometry:{type:'rectangle',x:0,y:0,width:45,height:90}},
    {id:'work-region',label:'Arbeitsform',kind:'form',status:'confirmed',geometry:{type:'rectangle',x:50,y:0,width:45,height:90}},
   ],
   views:[
    {id:'animal-view',label:'Tierform-Ansicht',regionIds:['animal-region']},
    {id:'work-view',label:'Arbeitsform-Ansicht',regionIds:['work-region']},
   ],
   forms:[
    {id:'animal-form',label:'Tierform',viewIds:['animal-view']},
    {id:'work-form',label:'Arbeitsform',viewIds:['work-view']},
   ],
   avatars:[{id:'pakachi',label:'PaKaChi',formIds:['animal-form','work-form']}],
   cameraCalibrations:[
    {id:'animal-cal',sourceImageSha256:hash,avatarId:'pakachi',formId:'animal-form',viewId:'animal-view',poseId:'animal-front',coordinateFrameId:frame,fx:.5,fy:.5,cx:.5,cy:.5,cameraToWorld:[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]},
    {id:'work-cal',sourceImageSha256:hash,avatarId:'pakachi',formId:'work-form',viewId:'work-view',poseId:'work-front',coordinateFrameId:frame,fx:.5,fy:.5,cx:.5,cy:.5,cameraToWorld:[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]},
   ],
  };
  const generationReference=(formId:string,viewId:string,regionId:string,label:string)=>({
   format:'pakachi-image-reference-generation',version:1,source:{sha256:hash,width:100,height:100},
   selection:{regionId,label,kind:'form',avatar:{id:'pakachi',label:'PaKaChi'},form:{id:formId,label},view:{id:viewId,label},
    crop:{x:0,y:0,width:45,height:90,sha256:'d'.repeat(64)},mask:{type:'rectangle',vertices:4,holes:0}},
  });
  const pair={
   avatarId:'pakachi',activeForm:'animal',
   animal:{formId:'animal-form',label:'Tierform',model:'QUJD',generationReference:generationReference('animal-form','animal-view','animal-region','Tierform')},
   humanoid:{formId:'work-form',label:'Arbeitsform',model:'REVG',generationReference:generationReference('work-form','work-view','work-region','Arbeitsform')},
  };
  const side={imageWidth:10,imageHeight:10,regionPixelCount:100,modelPixelCount:90,intersectionPixelCount:80,falsePositivePixelCount:10,falseNegativePixelCount:20,intersectionOverUnion:.8,precision:80/90,recall:.8,regionMask:new Uint8Array(100).fill(1),modelMask:new Uint8Array(100).fill(1)};
  const report={avatarId:'pakachi',animal:side,humanoid:{...side,intersectionOverUnion:.7},meanIntersectionOverUnion:.75,minimumIntersectionOverUnion:.7,meanPrecision:.85,meanRecall:.75};
  const panelModuleUrl='/src/studio-form-silhouette-pair-panel.ts';
  const {mountStudioFormSilhouettePairPanel}=await import(/* @vite-ignore */ panelModuleUrl);
  (window as any).__pairSelections=null;
  mountStudioFormSilhouettePairPanel(document.querySelector('#panel')!,doc,pair,async(animal:any,humanoid:any)=>{
   (window as any).__pairSelections={animal,humanoid};return report;
  });
  const invalidPair=structuredClone(pair);
  invalidPair.animal.formId='wrong-saved-slot';
  const invalidPanel=document.createElement('section');invalidPanel.id='invalid-panel';document.body.append(invalidPanel);
  mountStudioFormSilhouettePairPanel(invalidPanel,doc,invalidPair,async()=>report);
 });
 await expect(page.locator('#panel').getByRole('heading',{name:'Tierform'})).toBeVisible();
 await expect(page.locator('#panel').getByRole('heading',{name:'Arbeitsform'})).toBeVisible();
 await expect(page.locator('select').nth(0)).toHaveValue('animal-front');
 await expect(page.locator('select').nth(1)).toHaveValue('work-front');
 const frames=await page.locator('input').evaluateAll(inputs=>inputs.map(input=>(input as HTMLInputElement).value));
 expect(frames).toEqual(['pakachi-root','pakachi-root']);
 await page.getByRole('button',{name:'Tierform + Arbeitsform gemeinsam vergleichen'}).click();
 await expect(page.locator('#panel')).toContainText('Mittlere IoU: 75.00 %');
 await expect(page.locator('#panel')).toContainText('schwächste Form: 70.00 %');
 await expect(page.locator('#panel canvas')).toHaveCount(8);
 await expect(page.locator('#panel canvas[aria-label="Tierform · 2D/3D-Überlagerung"]')).toHaveCount(1);
 await expect(page.locator('#panel canvas[aria-label="Arbeitsform · 2D/3D-Überlagerung"]')).toHaveCount(1);
 const overlayPixel=await page.locator('#panel canvas[aria-label="Tierform · 2D/3D-Überlagerung"]').evaluate(canvas=>{
  const context=(canvas as HTMLCanvasElement).getContext('2d')!;
  return [...context.getImageData(0,0,1,1).data];
 });
 expect(overlayPixel[3]).toBe(132);
 expect(overlayPixel[0]).toBeGreaterThan(80);
 await expect(page.locator('#invalid-panel')).toContainText('Modellslot-ID und Originalreferenz-Identität stimmen nicht überein');
 const selections=await page.evaluate(()=> (window as any).__pairSelections);
 expect(selections.animal).toMatchObject({avatarId:'pakachi',formId:'animal-form',viewId:'animal-view',regionId:'animal-region',poseId:'animal-front',targetForm:'animal',meshCoordinateFrameId:'pakachi-root'});
 expect(selections.humanoid).toMatchObject({avatarId:'pakachi',formId:'work-form',viewId:'work-view',regionId:'work-region',poseId:'work-front',targetForm:'humanoid',meshCoordinateFrameId:'pakachi-root'});
});
