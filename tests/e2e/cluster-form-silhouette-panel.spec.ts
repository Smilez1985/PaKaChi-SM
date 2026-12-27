import {test,expect} from '@playwright/test';

test('Studio silhouette panel requires a confirmed linked region and renders a read-only comparison',async({page})=>{
 await page.route('**/',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><html><body><section id="panel"></section></body></html>'}));
 await page.goto('/');
 await page.evaluate(async()=>{
  const doc={
   format:'pakachi-image-reference',version:1,
   source:{sha256:'b'.repeat(64),width:16,height:16},
   regions:[
    {id:'region-confirmed',label:'Tierform',kind:'form',status:'confirmed',geometry:{type:'rectangle',x:2,y:2,width:12,height:12}},
    {id:'region-helper',label:'Hilfsregion',kind:'helper',status:'confirmed',geometry:{type:'rectangle',x:1,y:1,width:2,height:2}},
    {id:'region-suggested',label:'Vorschlag',kind:'form',status:'suggested',geometry:{type:'rectangle',x:1,y:1,width:2,height:2}},
   ],
   views:[{id:'view-front',label:'Front',regionIds:['region-confirmed','region-helper','region-suggested']}],
   forms:[{id:'form-animal',label:'Tierform',viewIds:['view-front']}],
   avatars:[{id:'avatar-pakachi',label:'PaKaChi',formIds:['form-animal']}],
   cameraCalibrations:[{id:'cal-front',sourceImageSha256:'b'.repeat(64),avatarId:'avatar-pakachi',formId:'form-animal',poseId:'neutral',viewId:'view-front',coordinateFrameId:'avatar-root',fx:.5,fy:.5,cx:.5,cy:.5,cameraToWorld:[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]}],
  };
  const report={sourceAssetSha256:'a'.repeat(64),coordinateFrameId:'avatar-root',imageWidth:16,imageHeight:16,regionPixelCount:144,modelPixelCount:140,intersectionPixelCount:130,unionPixelCount:154,falsePositivePixelCount:10,falseNegativePixelCount:14,intersectionOverUnion:130/154,precision:130/140,recall:130/144,regionMask:new Uint8Array(256).fill(1),modelMask:new Uint8Array(256).fill(1)};
  const panelModuleUrl='/src/cluster-form-silhouette-panel.ts';
  const {mountClusterFormSilhouettePanel}=await import(/* @vite-ignore */ panelModuleUrl);
  (window as any).__silhouetteSelection=null;
  mountClusterFormSilhouettePanel(document.querySelector('#panel')!,doc,async (selection:any)=>{(window as any).__silhouetteSelection=selection;return report;});
 });
 await page.locator('#silhouette-avatar').selectOption('avatar-pakachi');
 await page.locator('#silhouette-form').selectOption('form-animal');
 await page.locator('#silhouette-view').selectOption('view-front');
 const regions=await page.locator('#silhouette-region option').evaluateAll(options=>options.map(option=>(option as HTMLOptionElement).value));
 expect(regions).toContain('region-confirmed');
 expect(regions).not.toContain('region-helper');
 expect(regions).not.toContain('region-suggested');
 await page.locator('#silhouette-region').selectOption('region-confirmed');
 await expect(page.locator('#silhouette-pose')).toHaveValue('neutral');
 await expect(page.locator('#silhouette-coordinate-frame')).toHaveValue('avatar-root');
 await page.locator('#silhouette-target-form').selectOption('animal');
 await page.getByRole('button',{name:'2D-/3D-Silhouette berechnen'}).click();
 await expect(page.locator('#cluster-silhouette-results')).toContainText('Referenzpixel: 144');
 await expect(page.locator('#cluster-silhouette-results canvas')).toHaveCount(3);
 const selected=await page.evaluate(()=> (window as any).__silhouetteSelection);
 expect(selected).toEqual({avatarId:'avatar-pakachi',formId:'form-animal',viewId:'view-front',regionId:'region-confirmed',poseId:'neutral',targetForm:'animal',meshCoordinateFrameId:'avatar-root'});
});
