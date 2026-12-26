import type { ImageReferenceDocument } from './image-reference.ts';
import type { ClusterFormSilhouetteSelection } from './cluster-form-silhouette-session.ts';
import type { ClusterSilhouetteComparisonReport } from './cluster-form-silhouette.ts';

export type ClusterSilhouetteCompare = (selection:ClusterFormSilhouetteSelection)=>Promise<ClusterSilhouetteComparisonReport>;

function field(labelText:string,id:string,parent:HTMLElement):HTMLSelectElement{
 const label=document.createElement('label');label.textContent=labelText;
 const select=document.createElement('select');select.id=id;
 const empty=document.createElement('option');empty.value='';empty.textContent='Bitte auswählen …';select.append(empty);
 label.append(select);parent.append(label);return select;
}
function canvas(title:string,width:number,height:number):{wrap:HTMLElement;canvas:HTMLCanvasElement}{
 const wrap=document.createElement('div');wrap.className='cluster-silhouette-result';wrap.style.minWidth='0';
 const heading=document.createElement('strong');heading.textContent=title;wrap.append(heading);
 const image=document.createElement('canvas');image.width=width;image.height=height;image.style.width='100%';image.style.height='auto';image.style.imageRendering='pixelated';image.setAttribute('aria-label',title);
 wrap.append(image);return {wrap,canvas:image};
}
function paintMask(target:HTMLCanvasElement,mask:Uint8Array,color:[number,number,number],background:[number,number,number]=[18,24,30]){
 const ctx=target.getContext('2d');if(!ctx)return;
 const image=ctx.createImageData(target.width,target.height);
 for(let i=0;i<mask.length;i++){const offset=i*4,inside=mask[i]===1;image.data[offset]=inside?color[0]:background[0];image.data[offset+1]=inside?color[1]:background[1];image.data[offset+2]=inside?color[2]:background[2];image.data[offset+3]=255;}
 ctx.putImageData(image,0,0);
}
function paintOverlay(target:HTMLCanvasElement,report:ClusterSilhouetteComparisonReport){
 const ctx=target.getContext('2d');if(!ctx)return;
 const image=ctx.createImageData(target.width,target.height);
 for(let i=0;i<report.regionMask.length;i++){
  const region=report.regionMask[i]===1,model=report.modelMask[i]===1,offset=i*4;
  const color=region&&model?[35,210,145]:model?[245,90,75]:region?[65,145,245]:[18,24,30];
  image.data[offset]=color[0]!;image.data[offset+1]=color[1]!;image.data[offset+2]=color[2]!;image.data[offset+3]=255;
 }
 ctx.putImageData(image,0,0);
}
function paintSource(target:HTMLCanvasElement,doc:ImageReferenceDocument,report:ClusterSilhouetteComparisonReport){
 const ctx=target.getContext('2d');if(!ctx)return;
 paintMask(target,report.regionMask,[80,190,140],[18,24,30]);
 const asset=doc.source.asset;if(!asset)return;
 const image=new Image();
 image.onload=()=>{if(target.isConnected){ctx.clearRect(0,0,target.width,target.height);ctx.drawImage(image,0,0,target.width,target.height);ctx.fillStyle='rgba(40,190,130,.22)';ctx.fillRect(0,0,target.width,target.height);const maskCanvas=document.createElement('canvas');maskCanvas.width=target.width;maskCanvas.height=target.height;const maskContext=maskCanvas.getContext('2d');if(!maskContext)return;const mask=maskContext.createImageData(target.width,target.height);for(let i=0;i<report.regionMask.length;i++)mask.data[i*4+3]=report.regionMask[i]?255:0;maskContext.putImageData(mask,0,0);ctx.globalCompositeOperation='destination-in';ctx.drawImage(maskCanvas,0,0);ctx.globalCompositeOperation='source-over';}};
 image.src='data:'+asset.mediaType+';base64,'+asset.data;
}

export function mountClusterFormSilhouettePanel(container:HTMLElement,documentRef:ImageReferenceDocument,onCompare:ClusterSilhouetteCompare):void{
 container.replaceChildren();
 const heading=document.createElement('h3');heading.textContent='2D-Referenz ↔ 3D-Silhouette vergleichen';container.append(heading);
 const help=document.createElement('p');help.className='subtle';help.textContent='Vergleicht die bestätigte Pixelkontur einer ausgewählten Referenzregion mit der aus den echten Mesh-Dreiecken projizierten 3D-Silhouette. Der Vergleich ist rein lesend: keine Geometrie, Zuordnung oder Referenz wird verändert.';container.append(help);
 const avatar=field('Referenz-Avatar','silhouette-avatar',container);
 for(const item of documentRef.avatars){const option=document.createElement('option');option.value=item.id;option.textContent=item.label+' · '+item.id;avatar.append(option);}
 const form=field('Referenz-Form','silhouette-form',container);
 const view=field('Referenz-Ansicht','silhouette-view',container);
 const region=field('Bestätigte Bildregion','silhouette-region',container);
 const pose=field('Kalibrierte Pose','silhouette-pose',container);
 const target=field('Zielmodell-Form','silhouette-target-form',container);
 for(const [value,label] of [['animal','Tierform'],['humanoid','Arbeitsform']]){const option=document.createElement('option');option.value=value;option.textContent=label;target.append(option);}
 const frameLabel=document.createElement('label');frameLabel.textContent='Zielmodell-Koordinatenrahmen-ID';
 const frame=document.createElement('input');frame.id='silhouette-coordinate-frame';frame.placeholder='Muss exakt zur Kamerakalibrierung passen';frameLabel.append(frame);container.append(frameLabel);
 const status=document.createElement('p');status.setAttribute('role','status');status.className='subtle';container.append(status);
 const button=document.createElement('button');button.type='button';button.textContent='2D-/3D-Silhouette berechnen';container.append(button);
 const results=document.createElement('div');results.id='cluster-silhouette-results';container.append(results);
 const refreshForms=()=>{
  form.replaceChildren(new Option('Bitte auswählen …',''));
  const selected=documentRef.avatars.find(item=>item.id===avatar.value);
  for(const id of selected?.formIds??[]){const item=documentRef.forms.find(value=>value.id===id);if(item)form.add(new Option(item.label+' · '+item.id,item.id));}
  refreshViews();
 };
 const refreshViews=()=>{
  view.replaceChildren(new Option('Bitte auswählen …',''));
  const selected=documentRef.forms.find(item=>item.id===form.value);
  for(const id of selected?.viewIds??[]){const item=documentRef.views.find(value=>value.id===id);if(item)view.add(new Option(item.label+' · '+item.id,item.id));}
  refreshRegions();
 };
 const refreshRegions=()=>{
  region.replaceChildren(new Option('Bitte auswählen …',''));
  const selected=documentRef.views.find(item=>item.id===view.value);
  for(const id of selected?.regionIds??[]){const item=documentRef.regions.find(value=>value.id===id);if(item&&item.status==='confirmed'&&item.kind!=='helper')region.add(new Option(item.label+' · '+item.id,item.id));}
  refreshPoses();
 };
 const refreshPoses=()=>{
  pose.replaceChildren(new Option('Bitte auswählen …',''));
  const matches=(documentRef.cameraCalibrations??[]).filter(camera=>camera.avatarId===avatar.value&&camera.formId===form.value&&camera.viewId===view.value&&camera.sourceImageSha256.toLowerCase()===documentRef.source.sha256.toLowerCase());
  for(const id of [...new Set(matches.map(item=>item.poseId))])pose.add(new Option(id,id));
  const selected=matches.find(item=>item.poseId===pose.value)??matches[0];
  if(selected){pose.value=selected.poseId;if(!frame.value)frame.value=selected.coordinateFrameId??'';}
 };
 avatar.addEventListener('change',refreshForms);form.addEventListener('change',refreshViews);view.addEventListener('change',refreshRegions);
 pose.addEventListener('change',()=>{const selected=(documentRef.cameraCalibrations??[]).find(camera=>camera.avatarId===avatar.value&&camera.formId===form.value&&camera.viewId===view.value&&camera.poseId===pose.value&&camera.sourceImageSha256.toLowerCase()===documentRef.source.sha256.toLowerCase());if(selected)frame.value=selected.coordinateFrameId??'';});
 refreshForms();
 button.addEventListener('click',()=>{void(async()=>{
  if(button.disabled)return;button.disabled=true;results.replaceChildren();status.textContent='Meshinventar und Kalibrierung prüfen …';
  try{
   const selection:ClusterFormSilhouetteSelection={avatarId:avatar.value,formId:form.value,viewId:view.value,regionId:region.value,poseId:pose.value,targetForm:target.value as 'animal'|'humanoid',meshCoordinateFrameId:frame.value.trim()};
   const report=await onCompare(selection);
   if(!container.isConnected)return;
   status.textContent='Vergleich abgeschlossen · IoU '+(report.intersectionOverUnion*100).toFixed(2)+' % · Präzision '+(report.precision*100).toFixed(2)+' % · Trefferquote '+(report.recall*100).toFixed(2)+' %';
   const stats=document.createElement('p');stats.textContent='Referenzpixel: '+report.regionPixelCount+' · Modellpixel: '+report.modelPixelCount+' · Schnittmenge: '+report.intersectionPixelCount+' · Falsch positiv: '+report.falsePositivePixelCount+' · Falsch negativ: '+report.falseNegativePixelCount;results.append(stats);
   const grid=document.createElement('div');grid.className='cluster-silhouette-grid';grid.style.display='grid';grid.style.gridTemplateColumns='repeat(auto-fit,minmax(180px,1fr))';grid.style.gap='12px';
   const source=canvas('Bestätigte 2D-Region',report.imageWidth,report.imageHeight),model=canvas('Projizierte 3D-Silhouette',report.imageWidth,report.imageHeight),overlay=canvas('Abweichungskarte',report.imageWidth,report.imageHeight);
   paintSource(source.canvas,documentRef,report);paintMask(model.canvas,report.modelMask,[50,205,160]);paintOverlay(overlay.canvas,report);
   grid.append(source.wrap,model.wrap,overlay.wrap);results.append(grid);
   const legend=document.createElement('p');legend.className='subtle';legend.textContent='Abweichungskarte: Grün = Überdeckung · Rot = Modell außerhalb der Referenz · Blau = Referenz ohne Modellabdeckung. Die Kennzahlen bewerten nur die Silhouette, nicht Fell, Farben, Materialien oder anatomische Korrektheit.';results.append(legend);
  }catch(error){status.textContent=error instanceof Error?error.message:String(error);}
  finally{button.disabled=false;}
 })();});
}
