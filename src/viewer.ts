import {enablePoseMorphs,poseMorphBindingCompatible,updatePoseMorphs} from './pose-morphs.ts';
import {AnimationClock} from './animation-clock.ts';
import * as THREE from 'three';
import { StudioView } from './studio-view.ts';
import type { StudioRig } from './studio-rig.ts';
import { ArcballControls } from 'three/addons/controls/ArcballControls.js';
import { MouseNavigation } from './mouse-navigation.ts';
import { options } from './options.ts';
import { modelCenter, rotateCamera } from './camera.ts';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';

export function disposeModel(root: THREE.Object3D): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();
  const skeletons = new Set<THREE.Skeleton>();
  root.traverse(object => {
    if (object instanceof THREE.Mesh) {
      geometries.add(object.geometry);
      (Array.isArray(object.material) ? object.material : [object.material]).forEach(m => materials.add(m));
    }
    if (object instanceof THREE.SkinnedMesh) skeletons.add(object.skeleton);
  });
  materials.forEach(m => {
    Object.values(m).forEach(value => { if (value instanceof THREE.Texture) textures.add(value); });
    m.dispose();
  });
  geometries.forEach(g => g.dispose());
  textures.forEach(t => t.dispose());
  skeletons.forEach(s => s.dispose());
}

export async function parseModel(buffer: ArrayBuffer): Promise<GLTF> {
  // Models must be self-contained. No hidden network requests from an imported asset.
  const manager = new THREE.LoadingManager();
  manager.setURLModifier(url => {
    if (url.startsWith('data:') || url.startsWith('blob:')) return url;
    throw new Error('Das Modell verweist auf externe Dateien. Bitte als eigenständige GLB-Datei exportieren.');
  });
  const gltf = await new GLTFLoader(manager).parseAsync(buffer, '');
  // Stable, unique names also make unnamed or duplicate imported clips selectable.
  const names = new Set<string>();
  gltf.animations.forEach((clip, index) => {
    const base = clip.name.trim() || `Bewegung ${index + 1}`;
    let name = base;
    let suffix = 2;
    while (names.has(name)) name = `${base} (${suffix++})`;
    clip.name = name;
    names.add(name);
  });
  return gltf;
}

/** Reject malformed animation clips and tracks before they can enter a project. */
export function validateRenderableAnimations(root:THREE.Object3D,clips:THREE.AnimationClip[]):{clips:number;tracks:number;keyframes:number}{
 let tracks=0,keyframes=0;
 const clipNames=new Set<string>();
 for(let clipIndex=0;clipIndex<clips.length;clipIndex++){
  const clip=clips[clipIndex];
  if(!clip||typeof clip.name!=='string'||!clip.name.trim()||clipNames.has(clip.name))throw new Error(`form-model-invalid-animation-name-${clipIndex}`);
  clipNames.add(clip.name);
  if(!Number.isFinite(clip.duration)||clip.duration<0)throw new Error(`form-model-invalid-animation-duration-${clipIndex}`);
  if(!Array.isArray(clip.tracks)||clip.tracks.length===0)throw new Error(`form-model-empty-animation-${clipIndex}`);
  const boundProperties=new Set<string>();
  const boundMorphTargets=new Map<string,Set<number>|null>();
  for(let trackIndex=0;trackIndex<clip.tracks.length;trackIndex++){
   const track=clip.tracks[trackIndex],label=`${clipIndex}-${trackIndex}`;
   if(typeof track.name!=='string'||!track.name.trim())throw new Error(`form-model-invalid-animation-track-name-${label}`);
   let binding:ReturnType<typeof THREE.PropertyBinding.parseTrackName>;
   try{binding=THREE.PropertyBinding.parseTrackName(track.name);}catch{throw new Error(`form-model-invalid-animation-track-binding-${label}`);}
   // PropertyBinding.findNode resolves names by first match. Reject ambiguous names
   // before accepting a track, otherwise a valid-looking animation can bind the wrong bone.
   let namedMatches=0;
   if(binding.nodeName===root.name)namedMatches=1;
   else{
    root.traverse(candidate=>{if(candidate.name===binding.nodeName)namedMatches++;});
    // findNode checks names before UUIDs. A child named like the root UUID would
    // therefore shadow the UUID lookup and silently redirect the animation.
    if(binding.nodeName===root.uuid){
     if(namedMatches>0)throw new Error(`form-model-animation-target-ambiguous-${label}`);
     namedMatches=1;
    }
   }
   if(namedMatches>1)throw new Error(`form-model-animation-target-ambiguous-${label}`);
   const resolvedNode=THREE.PropertyBinding.findNode(root,binding.nodeName);
   if(!resolvedNode)throw new Error(`form-model-animation-target-missing-${label}`);
   const node=resolvedNode as THREE.Object3D;
   const property=binding.propertyName;
   if(property!=='position'&&property!=='quaternion'&&property!=='scale'&&property!=='morphTargetInfluences')throw new Error(`form-model-animation-property-unsupported-${label}`);
   let propertyTarget:number|null=null;
   let expectedSize=property==='quaternion'?4:3;
   if(property==='morphTargetInfluences'){
    if(!(node instanceof THREE.Mesh)||!node.morphTargetInfluences)throw new Error(`form-model-animation-morph-target-missing-${label}`);
    const target=binding.propertyIndex;
    if(target!==undefined&&target!==null){
     const dictionary=node.morphTargetDictionary;
     const targetIndex=typeof target==='number'?target:dictionary&&String(target) in dictionary?dictionary[String(target)]:/^\d+$/.test(String(target))?Number(target):-1;
     if(!Number.isInteger(targetIndex)||targetIndex<0||targetIndex>=node.morphTargetInfluences.length)throw new Error(`form-model-animation-morph-name-missing-${label}`);
     propertyTarget=targetIndex;
     expectedSize=1;
    }else expectedSize=node.morphTargetInfluences.length;
    const previous=boundMorphTargets.get(node.uuid);
    if(previous===null||propertyTarget===null&&previous!==undefined||propertyTarget!==null&&previous?.has(propertyTarget))throw new Error(`form-model-animation-duplicate-binding-${label}`);
    if(propertyTarget===null)boundMorphTargets.set(node.uuid,null);
    else{const targets=previous??new Set<number>();targets.add(propertyTarget);boundMorphTargets.set(node.uuid,targets);}
   }else{
    if(binding.propertyIndex!==undefined&&binding.propertyIndex!==null)throw new Error(`form-model-animation-property-index-invalid-${label}`);
    const bindingKey=JSON.stringify([node.uuid,property]);
    if(boundProperties.has(bindingKey))throw new Error(`form-model-animation-duplicate-binding-${label}`);
    boundProperties.add(bindingKey);
   }
   const storedValueSize=track.getValueSize();
   const isCubicSpline=(track as unknown as {createInterpolant?:{isInterpolantFactoryMethodGLTFCubicSpline?:boolean}}).createInterpolant?.isInterpolantFactoryMethodGLTFCubicSpline===true;
   if(storedValueSize!==expectedSize*(isCubicSpline?3:1))throw new Error(`form-model-animation-value-size-${label}`);
   const valueSize=expectedSize;
   const times=track.times,values=track.values;
   if(times.length===0||values.length===0||values.length%(times.length*valueSize)!==0)throw new Error(`form-model-animation-keyframe-shape-${label}`);
   const valueMultiplier=values.length/(times.length*valueSize);
   // glTF CUBICSPLINE stores in-tangent, value and out-tangent for each key.
   if(valueMultiplier!==1&&valueMultiplier!==3)throw new Error(`form-model-animation-keyframe-shape-${label}`);
   let previous=-Infinity;
   for(let i=0;i<times.length;i++){
    const time=times[i];
    if(!Number.isFinite(time)||time<0||time<=previous||time>clip.duration+1e-5)throw new Error(`form-model-animation-invalid-time-${label}`);
    previous=time;
   }
   for(let i=0;i<values.length;i++)if(!Number.isFinite(values[i]))throw new Error(`form-model-animation-non-finite-value-${label}`);
   if(property==='quaternion'){
    for(let i=0;i<times.length;i++){
     const offset=(i*valueMultiplier+(valueMultiplier===3?1:0))*4;
     const x=values[offset],y=values[offset+1],z=values[offset+2],w=values[offset+3];
     const length=Math.hypot(x,y,z,w);
     if(!Number.isFinite(length)||Math.abs(length-1)>1e-2)throw new Error(`form-model-animation-invalid-quaternion-${label}`);
    }
   }
   tracks++;keyframes+=times.length;
  }
 }
 return {clips:clips.length,tracks,keyframes};
}

/** Reject malformed generated geometry before it can enter a project. */
export function validateRenderableModel(root:THREE.Object3D):{meshes:number;triangles:number;vertices:number}{
 let meshes=0,triangles=0,vertices=0;
 const validateAttribute=(attribute:THREE.BufferAttribute|THREE.InterleavedBufferAttribute,label:string,expectedCount:number)=>{
  if(attribute.count!==expectedCount||attribute.itemSize<1||attribute.itemSize>4)throw new Error(`form-model-invalid-${label}-attribute`);
  for(let i=0;i<attribute.count;i++)for(let component=0;component<attribute.itemSize;component++){
   if(!Number.isFinite(attribute.getComponent(i,component)))throw new Error(`form-model-non-finite-${label}`);
  }
 };
 root.traverse(object=>{
  if(!(object instanceof THREE.Mesh))return;
  meshes++;
  const geometry=object.geometry,position=geometry.getAttribute('position');
  if(!position||position.itemSize<3||position.count<3)throw new Error('form-model-invalid-position-attribute');
  validateAttribute(position,'position',position.count);
  for(const [name,attribute] of Object.entries(geometry.attributes)){
   if(name==='position')continue;
   validateAttribute(attribute as THREE.BufferAttribute|THREE.InterleavedBufferAttribute,name,position.count);
  }
  for(const [name,targets] of Object.entries(geometry.morphAttributes) as [string,(THREE.BufferAttribute|THREE.InterleavedBufferAttribute)[]][]){
   for(let targetIndex=0;targetIndex<targets.length;targetIndex++){
    validateAttribute(targets[targetIndex] as THREE.BufferAttribute|THREE.InterleavedBufferAttribute,`morph-${name}-${targetIndex}`,position.count);
   }
  }
  const skinIndex=geometry.getAttribute('skinIndex'),skinWeight=geometry.getAttribute('skinWeight');
  if(object instanceof THREE.SkinnedMesh){
   const bones=new Set<THREE.Bone>();root.traverse(node=>{if(node instanceof THREE.Bone)bones.add(node);});
   const skeleton=object.skeleton;
   if(!skinIndex||!skinWeight||skinIndex.itemSize!==4||skinWeight.itemSize!==4)throw new Error('form-model-invalid-skin-attributes');
   if(skeleton.bones.length===0||skeleton.bones.length>256||skeleton.boneInverses.length!==skeleton.bones.length)throw new Error('form-model-invalid-skeleton');
   if(skeleton.bones.some(bone=>!bones.has(bone)))throw new Error('form-model-skeleton-bone-outside-root');
   for(const inverse of skeleton.boneInverses)for(const value of inverse.elements)if(!Number.isFinite(value))throw new Error('form-model-invalid-bone-inverse');
   for(let i=0;i<position.count;i++){
    let total=0;
    for(let component=0;component<4;component++){
     const boneIndex=skinIndex.getComponent(i,component),weight=skinWeight.getComponent(i,component);
     if(!Number.isInteger(boneIndex)||boneIndex<0||boneIndex>=skeleton.bones.length)throw new Error('form-model-invalid-skin-index');
     if(!Number.isFinite(weight)||weight<0)throw new Error('form-model-invalid-skin-weight');
     total+=weight;
    }
    if(!Number.isFinite(total)||total<=0||Math.abs(total-1)>1e-3)throw new Error('form-model-unnormalized-skin-weight');
   }
   for(const value of object.bindMatrix.elements)if(!Number.isFinite(value))throw new Error('form-model-invalid-bind-matrix');
   for(const value of object.bindMatrixInverse.elements)if(!Number.isFinite(value))throw new Error('form-model-invalid-bind-matrix-inverse');
  }else if(skinIndex||skinWeight)throw new Error('form-model-skin-attributes-without-skinned-mesh');
  const index=geometry.getIndex(),elementCount=index?.count??position.count;
  if(elementCount<3||elementCount%3!==0)throw new Error('form-model-invalid-triangle-count');
  if(index)for(let i=0;i<index.count;i++)if(!Number.isInteger(index.getX(i))||index.getX(i)<0||index.getX(i)>=position.count)throw new Error('form-model-invalid-triangle-index');
  triangles+=elementCount/3;vertices+=position.count;
 });
 if(meshes===0||triangles===0)throw new Error('form-model-has-no-visible-mesh');
 modelBounds(root);
 return {meshes,triangles,vertices};
}

export function modelBounds(root:THREE.Object3D):THREE.Box3 {
  root.updateMatrixWorld(true);const bounds=new THREE.Box3().setFromObject(root),size=bounds.getSize(new THREE.Vector3());
  if(!Number.isFinite(size.length())||size.length()===0)throw new Error('Das Modell enthält keine sichtbare Geometrie.');
  return bounds;
}

export class Viewer {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(34, 1, 0.01, 100);
  private readonly controls: ArcballControls & {target:THREE.Vector3; _gizmos:THREE.Group};
  private readonly mouse:MouseNavigation;
  private floor: THREE.Mesh;
  private readonly holder = new THREE.Group();
  private model: THREE.Object3D | null = null;
  private skeleton: THREE.SkeletonHelper | null = null;
  private skeletonSignature = '';
  private frame = 0;
  private readonly clock = new AnimationClock(performance.now());
  private readonly visibilityChanged = () => this.clock.reset(performance.now());
  private readonly resize: ResizeObserver;
  onFrame: (delta: number) => void = () => {};

  constructor(container: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.25;
    this.renderer.domElement.setAttribute('aria-label', 'Drehbare 3D-Ansicht des Avatars');
    container.append(this.renderer.domElement);
    this.controls = new ArcballControls(this.camera, this.renderer.domElement, this.scene) as ArcballControls & {target:THREE.Vector3; _gizmos:THREE.Group};
    this.controls.unsetMouseAction(1);
    this.mouse=new MouseNavigation(this.renderer.domElement,this.camera,()=>modelCenter(this.model),
      active=>{this.controls.enabled=!active;},(rotation,pivot)=>{this.controls.target.copy(this.controls._gizmos.position).sub(pivot).applyQuaternion(rotation).add(pivot);this.controls.setCamera(this.camera);this.controls.setGizmosVisible(false);},()=>options.invertMiddleRotation);
    this.controls.enableAnimations = false;
    this.controls.enablePan = true;
    this.controls.cursorZoom = true;
    this.controls.minDistance = 0.08;
    this.controls.maxDistance = 9;
    this.controls.setGizmosVisible(false);
    this.scene.add(new THREE.HemisphereLight(0xe5f5ff, 0x75857a, 2.8));
    const key = new THREE.DirectionalLight(0xffffff, 4);
    key.position.set(3, 5, 4);
    this.scene.add(key);
    const rim = new THREE.DirectionalLight(0xb6e8da, 2.5);
    rim.position.set(-4, 3, -3);
    this.scene.add(rim);
    const floor = this.floor = new THREE.Mesh(new THREE.CylinderGeometry(1.23, 1.27, 0.07, 64),
      new THREE.MeshStandardMaterial({ color: 0xc7d6c9, roughness: 0.9 }));
    floor.position.y = -0.055;
    this.scene.add(floor, this.holder);
    this.resetCamera();
    this.resize = new ResizeObserver(() => {
      const { width, height } = container.getBoundingClientRect();
      this.renderer.setSize(Math.max(1, width), Math.max(1, height));
      this.camera.aspect = Math.max(1, width) / Math.max(1, height);
      this.camera.updateProjectionMatrix();
    });
    this.resize.observe(container);
    document.addEventListener('visibilitychange',this.visibilityChanged);
    const render = (now: number) => {
      this.frame = requestAnimationFrame(render);
      const elapsed = this.clock.tick(now);
      const delta = document.hidden ? 0 : elapsed;
      this.onFrame(delta);if(this.model)updatePoseMorphs(this.model);
      if(this.skeleton?.visible)this.refreshSkeleton();
      this.controls.update();
      this.renderer.render(this.scene, this.camera);
    };
    this.frame = requestAnimationFrame(render);
  }

  show(root: THREE.Object3D): void {
    const bounds = modelBounds(root);
    this.clear();
    const size = bounds.getSize(new THREE.Vector3());
    const center = bounds.getCenter(new THREE.Vector3());
    // Normalize through a parent, preserving root animation coordinates and skeleton binding.
    const scale = 2.4 / Math.max(size.x, size.y, size.z);
    this.holder.scale.setScalar(scale);
    this.holder.position.set(-center.x * scale, -bounds.min.y * scale, -center.z * scale);
    this.holder.add(root);
    this.model = root;
    enablePoseMorphs(root,poseMorphBindingCompatible(root));updatePoseMorphs(root);
    this.skeleton = new THREE.SkeletonHelper(root);
    this.skeleton.visible = false;
    this.scene.add(this.skeleton);
    this.resetCamera();
  }

  createStudioView(rig: StudioRig): StudioView { // Arcball keeps its live pan/zoom center in the gizmo group (Three.js 0.186.1).
    const controls=this.controls;
    return new StudioView(rig,this.camera,this.renderer.domElement,{get enabled(){return controls.enabled;},set enabled(value:boolean){controls.enabled=value;},get target(){return controls._gizmos.position;}},this.scene); }

  private refreshSkeleton(){
    if(!this.model||!this.skeleton)return;
    const nodes:string[]=[];this.model.traverse(n=>{if(n instanceof THREE.Bone)nodes.push(n.uuid+':'+n.parent?.uuid);});const signature=nodes.join('|');
    if(signature===this.skeletonSignature)return;this.skeletonSignature=signature;
    const visible=this.skeleton.visible;this.scene.remove(this.skeleton);this.skeleton.dispose();this.skeleton=new THREE.SkeletonHelper(this.model);this.skeleton.visible=visible;this.scene.add(this.skeleton);
  }
  showSkeleton(visible: boolean): void { if (this.skeleton){this.skeleton.visible = visible;if(visible)this.refreshSkeleton();} }
  resetCamera(): void {
    this.camera.up.set(0,1,0);
    const target=modelCenter(this.model);
    let distance=6.5;
    if(this.model){
      this.model.updateWorldMatrix(true,true);
      const bounds=new THREE.Box3().setFromObject(this.model,true);
      if(!bounds.isEmpty()){
        const sphere=bounds.getBoundingSphere(new THREE.Sphere());
        const verticalHalf=THREE.MathUtils.degToRad(this.camera.fov/2);
        const horizontalHalf=Math.atan(Math.tan(verticalHalf)*Math.max(.1,this.camera.aspect));
        const limitingHalf=Math.max(.05,Math.min(verticalHalf,horizontalHalf));
        distance=Math.max(.5,sphere.radius/Math.sin(limitingHalf)*1.12);
      }
    }
    const direction=new THREE.Vector3(3.2,2.1,5.5).normalize();
    this.camera.position.copy(target).addScaledVector(direction,distance);
    this.controls.target.copy(target);
    this.controls.setCamera(this.camera);
    this.controls.setGizmosVisible(false);
    this.controls.update();
  }
  setStudio(active:boolean):void {this.floor.visible=!active;if(active)this.controls.unsetMouseAction(0);else this.controls.setMouseAction('ROTATE',0);}
  rollView(degrees:number):void {
    const pivot=modelCenter(this.model),rotation=rotateCamera(this.camera,pivot,this.camera.getWorldDirection(new THREE.Vector3()),THREE.MathUtils.degToRad(degrees));
    this.controls.target.copy(this.controls._gizmos.position).sub(pivot).applyQuaternion(rotation).add(pivot);
    this.controls.setCamera(this.camera);this.controls.setGizmosVisible(false);
  }
  setView(side:string):void {
    const directions:Record<string,number[]>={front:[0,0,1],back:[0,0,-1],left:[-1,0,0],right:[1,0,0],top:[0,1,0],bottom:[0,-1,0]};
    const vector=directions[side];if(!vector)return;
    this.controls.target.copy(modelCenter(this.model));
    const distance=this.camera.position.distanceTo(this.controls.target);
    this.camera.up.set(0,1,0);if(side==='top')this.camera.up.set(0,0,-1);if(side==='bottom')this.camera.up.set(0,0,1);
    this.camera.position.copy(this.controls.target).add(new THREE.Vector3().fromArray(vector).multiplyScalar(distance));
    this.controls.setCamera(this.camera);this.controls.setGizmosVisible(false);
  }
  clear(): void {
    if (this.skeleton) { this.scene.remove(this.skeleton); this.skeleton.dispose(); this.skeleton = null; }
    if (this.model) { this.holder.remove(this.model); disposeModel(this.model); this.model = null; }
  }
  dispose(): void {
    cancelAnimationFrame(this.frame);
    document.removeEventListener('visibilitychange',this.visibilityChanged);
    this.resize.disconnect();
    this.mouse.dispose();
    this.controls.dispose();
    this.clear();
    disposeModel(this.scene);
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
