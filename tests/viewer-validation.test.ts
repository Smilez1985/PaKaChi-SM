import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {validateRenderableModel,validateRenderableAnimations} from '../src/viewer.ts';

function mesh(){
 const geometry=new THREE.BufferGeometry();
 geometry.setAttribute('position',new THREE.Float32BufferAttribute([0,0,0,1,0,0,0,1,0],3));
 geometry.setIndex([0,1,2]);
 return new THREE.Mesh(geometry,new THREE.MeshBasicMaterial());
}
test('renderable model accepts finite positions and aligned vertex attributes',()=>{
 const root=new THREE.Group(),item=mesh();
 item.geometry.setAttribute('normal',new THREE.Float32BufferAttribute([0,0,1,0,0,1,0,0,1],3));
 item.geometry.setAttribute('uv',new THREE.Float32BufferAttribute([0,0,1,0,0,1],2));
 root.add(item);
 assert.deepEqual(validateRenderableModel(root),{meshes:1,triangles:1,vertices:3});
});
test('renderable model rejects non-finite values in non-position vertex attributes',()=>{
 for(const [name,values] of [['normal',[0,0,1,0,0,1,0,Number.NaN,1]],['uv',[0,0,1,0,0,Number.POSITIVE_INFINITY]]] as const){
  const item=mesh();item.geometry.setAttribute(name,new THREE.Float32BufferAttribute(values, name==='normal'?3:2));
  assert.throws(()=>validateRenderableModel(item),new RegExp(`form-model-non-finite-${name}`));
 }
});
test('renderable model rejects mismatched vertex attribute counts',()=>{
 const item=mesh();item.geometry.setAttribute('uv',new THREE.Float32BufferAttribute([0,0,1,0],2));
 assert.throws(()=>validateRenderableModel(item),/form-model-invalid-uv-attribute/);
});
test('renderable model validates morph target values and vertex counts',()=>{
 const item=mesh();
 item.geometry.morphAttributes.position=[new THREE.Float32BufferAttribute([0,0,0,1,0,0,0,Number.NaN,0],3)];
 assert.throws(()=>validateRenderableModel(item),/form-model-non-finite-morph-position-0/);
 item.geometry.morphAttributes.position=[new THREE.Float32BufferAttribute([0,0,0,1,0,0],3)];
 assert.throws(()=>validateRenderableModel(item),/form-model-invalid-morph-position-0-attribute/);
});
test('renderable model rejects non-finite tangents and colors',()=>{
 const item=mesh();
 item.geometry.setAttribute('tangent',new THREE.Float32BufferAttribute([1,0,0,1,1,0,0,1,1,0,Number.NaN,1],4));
 assert.throws(()=>validateRenderableModel(item),/form-model-non-finite-tangent/);
});

function skinnedMesh(){
 const root=new THREE.Group(),bone=new THREE.Bone();root.add(bone);
 const geometry=new THREE.BufferGeometry();
 geometry.setAttribute('position',new THREE.Float32BufferAttribute([0,0,0,1,0,0,0,1,0],3));
 geometry.setAttribute('skinIndex',new THREE.Uint16BufferAttribute([0,0,0,0,0,0,0,0,0,0,0,0],4));
 geometry.setAttribute('skinWeight',new THREE.Float32BufferAttribute([1,0,0,0,1,0,0,0,1,0,0,0],4));
 geometry.setIndex([0,1,2]);
 const mesh=new THREE.SkinnedMesh(geometry,new THREE.MeshBasicMaterial());
 const skeleton=new THREE.Skeleton([bone]);mesh.bind(skeleton);root.add(mesh);
 return {root,mesh,geometry};
}
test('skinned model accepts valid bone bindings and normalized weights',()=>{
 const {root}=skinnedMesh();
 assert.deepEqual(validateRenderableModel(root),{meshes:1,triangles:1,vertices:3});
});
test('skinned model rejects missing or mismatched skin attributes',()=>{
 const {root,geometry}=skinnedMesh();geometry.deleteAttribute('skinWeight');
 assert.throws(()=>validateRenderableModel(root),/form-model-invalid-skin-attributes/);
});
test('skinned model rejects out-of-range bone indices and invalid weights',()=>{
 const a=skinnedMesh();a.geometry.getAttribute('skinIndex').setX(0,2);
 assert.throws(()=>validateRenderableModel(a.root),/form-model-invalid-skin-index/);
 const b=skinnedMesh();b.geometry.getAttribute('skinWeight').setX(0,-0.1);
 assert.throws(()=>validateRenderableModel(b.root),/form-model-invalid-skin-weight/);
 const c=skinnedMesh();c.geometry.getAttribute('skinWeight').setX(0,0.5);
 assert.throws(()=>validateRenderableModel(c.root),/form-model-unnormalized-skin-weight/);
});
test('skinned model rejects bones outside the model hierarchy and invalid inverse matrices',()=>{
 const a=skinnedMesh(),external=new THREE.Bone();a.mesh.skeleton.bones[0]=external;
 assert.throws(()=>validateRenderableModel(a.root),/form-model-skeleton-bone-outside-root/);
 const b=skinnedMesh();b.mesh.skeleton.boneInverses[0].elements[0]=Number.NaN;
 assert.throws(()=>validateRenderableModel(b.root),/form-model-invalid-bone-inverse/);
});
test('unskinned meshes cannot carry orphan skin attributes',()=>{
 const item=mesh();item.geometry.setAttribute('skinIndex',new THREE.Uint16BufferAttribute([0,0,0,0,0,0,0,0,0,0,0,0],4));
 assert.throws(()=>validateRenderableModel(item),/form-model-skin-attributes-without-skinned-mesh/);
});

function markCubicSpline(track:THREE.KeyframeTrack){
 const target=track as unknown as {createInterpolant:((...args:unknown[])=>unknown)&{isInterpolantFactoryMethodGLTFCubicSpline?:boolean}};
 target.createInterpolant=Object.assign((..._args:unknown[])=>null,{isInterpolantFactoryMethodGLTFCubicSpline:true});
}

function animationRoot(){
 const root=new THREE.Group(),bone=new THREE.Bone();bone.name='RootBone';root.add(bone);return {root,bone};
}
test('animation validation accepts valid transform tracks and glTF cubic-spline payloads',()=>{
 const {root}=animationRoot();
 const linear=new THREE.VectorKeyframeTrack('RootBone.position',[0,1],[0,0,0,1,0,0]);
 const cubic=new THREE.VectorKeyframeTrack('RootBone.scale',[0,1],[0,0,0,1,1,1,1,1,1,2,2,2,2,2,2,0,0,0]);
 markCubicSpline(cubic);
 // GLTFLoader marks its custom CUBICSPLINE interpolant explicitly.
 assert.deepEqual(validateRenderableAnimations(root,[new THREE.AnimationClip('valid',1,[linear,cubic])]),{clips:1,tracks:2,keyframes:4});
});
test('animation validation rejects invalid durations, empty clips and missing targets',()=>{
 const {root}=animationRoot();
 assert.throws(()=>validateRenderableAnimations(root,[new THREE.AnimationClip('bad',Number.NaN,[])]),/form-model-invalid-animation-duration/);
 assert.throws(()=>validateRenderableAnimations(root,[new THREE.AnimationClip('empty',1,[])]),/form-model-empty-animation/);
 const missing=new THREE.VectorKeyframeTrack('MissingBone.position',[0,1],[0,0,0,1,0,0]);
 assert.throws(()=>validateRenderableAnimations(root,[new THREE.AnimationClip('missing',1,[missing])]),/form-model-animation-target-missing/);
});
test('animation validation rejects unsupported properties and malformed timestamps',()=>{
 const {root}=animationRoot();
 const unsupported=new THREE.NumberKeyframeTrack('RootBone.visible',[0,1],[1,0]);
 assert.throws(()=>validateRenderableAnimations(root,[new THREE.AnimationClip('unsupported',1,[unsupported])]),/form-model-animation-property-unsupported/);
 const duplicate=new THREE.VectorKeyframeTrack('RootBone.position',[0,0],[0,0,0,1,0,0]);
 assert.throws(()=>validateRenderableAnimations(root,[new THREE.AnimationClip('duplicate',1,[duplicate])]),/form-model-animation-invalid-time/);
 const outside=new THREE.VectorKeyframeTrack('RootBone.position',[0,2],[0,0,0,1,0,0]);
 assert.throws(()=>validateRenderableAnimations(root,[new THREE.AnimationClip('outside',1,[outside])]),/form-model-animation-invalid-time/);
});
test('animation validation rejects non-finite keyframe values and invalid value sizes',()=>{
 const {root}=animationRoot();
 const nonFinite=new THREE.VectorKeyframeTrack('RootBone.position',[0,1],[0,0,0,1,Number.NaN,0]);
 assert.throws(()=>validateRenderableAnimations(root,[new THREE.AnimationClip('non-finite',1,[nonFinite])]),/form-model-animation-non-finite-value/);
 const wrongSize=new THREE.NumberKeyframeTrack('RootBone.position',[0,1],[0,1]);
 assert.throws(()=>validateRenderableAnimations(root,[new THREE.AnimationClip('wrong-size',1,[wrongSize])]),/form-model-animation-value-size/);
});

test('animation validation checks normalized quaternion keys including cubic spline value slots',()=>{
 const {root}=animationRoot();
 const valid=new THREE.QuaternionKeyframeTrack('RootBone.quaternion',[0,1],[0,0,0,1,0,0.7071068,0,0.7071068]);
 assert.deepEqual(validateRenderableAnimations(root,[new THREE.AnimationClip('rotation',1,[valid])]),{clips:1,tracks:1,keyframes:2});
 const invalid=new THREE.QuaternionKeyframeTrack('RootBone.quaternion',[0,1],[0,0,0,0,0,0,0,0]);
 assert.throws(()=>validateRenderableAnimations(root,[new THREE.AnimationClip('bad-rotation',1,[invalid])]),/form-model-animation-invalid-quaternion/);
 const cubic=new THREE.QuaternionKeyframeTrack('RootBone.quaternion',[0,1],[
  0,0,0,0, 0,0,0,1, 0,0,0,0,
  0,0,0,0, 0,0.7071068,0,0.7071068, 0,0,0,0
 ]);
 markCubicSpline(cubic);
 assert.equal(validateRenderableAnimations(root,[new THREE.AnimationClip('cubic-rotation',1,[cubic])]).keyframes,2);
 const invalidCubic=new THREE.QuaternionKeyframeTrack('RootBone.quaternion',[0,1],[
  0,0,0,0, 0,0,0,0, 0,0,0,0,
  0,0,0,0, 0,0.7071068,0,0.7071068, 0,0,0,0
 ]);
 markCubicSpline(invalidCubic);
 assert.throws(()=>validateRenderableAnimations(root,[new THREE.AnimationClip('bad-cubic-rotation',1,[invalidCubic])]),/form-model-animation-invalid-quaternion/);
 const malformed=new THREE.QuaternionKeyframeTrack('RootBone.quaternion',[0,1],new Array(24).fill(0));
 assert.throws(()=>validateRenderableAnimations(root,[new THREE.AnimationClip('unmarked-cubic',1,[malformed])]),/form-model-animation-value-size/);
});
test('animation validation resolves morph target names and numeric indices',()=>{
 const geometry=new THREE.BufferGeometry();
 geometry.setAttribute('position',new THREE.Float32BufferAttribute([0,0,0,1,0,0,0,1,0],3));
 geometry.morphAttributes.position=[new THREE.Float32BufferAttribute([0,0,0,0,0,0,0,0,0],3)];
 const face=new THREE.Mesh(geometry,new THREE.MeshBasicMaterial());face.name='Face';
 face.morphTargetDictionary={Smile:0};face.morphTargetInfluences=[0];
 const root=new THREE.Group();root.add(face);
 const named=new THREE.NumberKeyframeTrack('Face.morphTargetInfluences[Smile]',[0,1],[0,1]);
 assert.equal(validateRenderableAnimations(root,[new THREE.AnimationClip('named-morph',1,[named])]).tracks,1);
 const indexed=new THREE.NumberKeyframeTrack('Face.morphTargetInfluences[0]',[0,1],[0,1]);
 assert.equal(validateRenderableAnimations(root,[new THREE.AnimationClip('indexed-morph',1,[indexed])]).tracks,1);
 const missing=new THREE.NumberKeyframeTrack('Face.morphTargetInfluences[Missing]',[0,1],[0,1]);
 assert.throws(()=>validateRenderableAnimations(root,[new THREE.AnimationClip('missing-morph',1,[missing])]),/form-model-animation-morph-name-missing/);
});

test('animation validation rejects ambiguous duplicate node names',()=>{
 const root=new THREE.Group(),first=new THREE.Bone(),second=new THREE.Bone();
 first.name='Arm';second.name='Arm';root.add(first,second);
 const track=new THREE.VectorKeyframeTrack('Arm.position',[0,1],[0,0,0,1,0,0]);
 assert.throws(()=>validateRenderableAnimations(root,[new THREE.AnimationClip('ambiguous-target',1,[track])]),/form-model-animation-target-ambiguous/);
 const uniqueRoot=new THREE.Group(),unique=new THREE.Bone();unique.name='Arm';uniqueRoot.add(unique);
 const valid=new THREE.VectorKeyframeTrack('Arm.position',[0,1],[0,0,0,1,0,0]);
 assert.equal(validateRenderableAnimations(uniqueRoot,[new THREE.AnimationClip('unique-target',1,[valid])]).tracks,1);
 const uuidRoot=new THREE.Group(),shadow=new THREE.Bone();shadow.name=uuidRoot.uuid;uuidRoot.add(shadow);
 const shadowedUuid=new THREE.VectorKeyframeTrack(`${uuidRoot.uuid}.position`,[0,1],[0,0,0,1,0,0]);
 assert.throws(()=>validateRenderableAnimations(uuidRoot,[new THREE.AnimationClip('shadowed-root-uuid',1,[shadowedUuid])]),/form-model-animation-target-ambiguous/);
 const plainUuidRoot=new THREE.Group();
 const rootUuidTrack=new THREE.VectorKeyframeTrack(`${plainUuidRoot.uuid}.position`,[0,1],[0,0,0,1,0,0]);
 assert.equal(validateRenderableAnimations(plainUuidRoot,[new THREE.AnimationClip('root-uuid-target',1,[rootUuidTrack])]).tracks,1);
});
 
test('animation validation rejects duplicate bindings to the same animated property',()=>{
 const {root}=animationRoot();
 const first=new THREE.VectorKeyframeTrack('RootBone.position',[0,1],[0,0,0,1,0,0]);
 const duplicate=new THREE.VectorKeyframeTrack('RootBone.position',[0,1],[0,0,0,2,0,0]);
 assert.throws(()=>validateRenderableAnimations(root,[new THREE.AnimationClip('duplicate-position',1,[first,duplicate])]),/form-model-animation-duplicate-binding/);
 const geometry=new THREE.BufferGeometry();
 geometry.setAttribute('position',new THREE.Float32BufferAttribute([0,0,0,1,0,0,0,1,0],3));
 geometry.morphAttributes.position=[new THREE.Float32BufferAttribute([0,0,0,0,0,0,0,0,0],3)];
 const face=new THREE.Mesh(geometry,new THREE.MeshBasicMaterial());face.name='Face';
 face.morphTargetDictionary={Smile:0};face.morphTargetInfluences=[0];root.add(face);
 const named=new THREE.NumberKeyframeTrack('Face.morphTargetInfluences[Smile]',[0,1],[0,1]);
 const indexed=new THREE.NumberKeyframeTrack('Face.morphTargetInfluences[0]',[0,1],[0,1]);
 assert.throws(()=>validateRenderableAnimations(root,[new THREE.AnimationClip('duplicate-morph',1,[named,indexed])]),/form-model-animation-duplicate-binding/);
});

test('animation validation accepts full-array glTF morph tracks and rejects overlapping indexed tracks',()=>{
 const geometry=new THREE.BufferGeometry();
 geometry.setAttribute('position',new THREE.Float32BufferAttribute([0,0,0,1,0,0,0,1,0],3));
 geometry.morphAttributes.position=[
  new THREE.Float32BufferAttribute([0,0,0,0,0,0,0,0,0],3),
  new THREE.Float32BufferAttribute([0,0,0,0,0,0,0,0,0],3)
 ];
 const face=new THREE.Mesh(geometry,new THREE.MeshBasicMaterial());face.name='Face';
 face.morphTargetDictionary={Smile:0,Frown:1};face.morphTargetInfluences=[0,0];
 const root=new THREE.Group();root.add(face);
 const fullArray=new THREE.NumberKeyframeTrack('Face.morphTargetInfluences',[0,1],[0,0,1,1]);
 assert.deepEqual(validateRenderableAnimations(root,[new THREE.AnimationClip('full-morph-array',1,[fullArray])]),{clips:1,tracks:1,keyframes:2});
 const indexed=new THREE.NumberKeyframeTrack('Face.morphTargetInfluences[Smile]',[0,1],[0,1]);
 assert.throws(()=>validateRenderableAnimations(root,[new THREE.AnimationClip('overlap',1,[fullArray,indexed])]),/form-model-animation-duplicate-binding/);
});

test('animation validation allows independent properties on separate nodes and morph targets',()=>{
 const root=new THREE.Group();
 const left=new THREE.Bone();left.name='Left';root.add(left);
 const right=new THREE.Bone();right.name='Right';root.add(right);
 const leftTrack=new THREE.VectorKeyframeTrack('Left.position',[0,1],[0,0,0,1,0,0]);
 const rightTrack=new THREE.VectorKeyframeTrack('Right.position',[0,1],[0,0,0,0,1,0]);
 const geometry=new THREE.BufferGeometry();
 geometry.setAttribute('position',new THREE.Float32BufferAttribute([0,0,0,1,0,0,0,1,0],3));
 geometry.morphAttributes.position=[
  new THREE.Float32BufferAttribute([0,0,0,0,0,0,0,0,0],3),
  new THREE.Float32BufferAttribute([0,0,0,0,0,0,0,0,0],3)
 ];
 const face=new THREE.Mesh(geometry,new THREE.MeshBasicMaterial());face.name='Face';
 face.morphTargetDictionary={Smile:0,Frown:1};face.morphTargetInfluences=[0,0];root.add(face);
 const smile=new THREE.NumberKeyframeTrack('Face.morphTargetInfluences[Smile]',[0,1],[0,1]);
 const frown=new THREE.NumberKeyframeTrack('Face.morphTargetInfluences[Frown]',[0,1],[0,1]);
 assert.deepEqual(validateRenderableAnimations(root,[new THREE.AnimationClip('independent-bindings',1,[leftTrack,rightTrack,smile,frown])]),{clips:1,tracks:4,keyframes:8});
});

test('animation validation scopes duplicate bindings to each clip',()=>{
 const root=new THREE.Group();
 const bone=new THREE.Bone();bone.name='Animated';root.add(bone);
 const first=new THREE.VectorKeyframeTrack('Animated.position',[0,1],[0,0,0,1,0,0]);
 const second=new THREE.VectorKeyframeTrack('Animated.position',[0,1],[0,0,0,0,1,0]);
 assert.deepEqual(validateRenderableAnimations(root,[
  new THREE.AnimationClip('walk',1,[first]),
  new THREE.AnimationClip('reach',1,[second])
 ]),{clips:2,tracks:2,keyframes:4});
});

test('animation validation rejects empty and duplicate clip names',()=>{
 const root=new THREE.Group();
 const bone=new THREE.Bone();bone.name='Animated';root.add(bone);
 const makeClip=(name:string)=>new THREE.AnimationClip(name,1,[
  new THREE.VectorKeyframeTrack('Animated.position',[0,1],[0,0,0,1,0,0])
 ]);
 assert.throws(()=>validateRenderableAnimations(root,[makeClip(''),makeClip('walk')]),/form-model-invalid-animation-name/);
 assert.throws(()=>validateRenderableAnimations(root,[makeClip('walk'),makeClip('walk')]),/form-model-invalid-animation-name/);
 assert.deepEqual(validateRenderableAnimations(root,[makeClip('walk'),makeClip('reach')]),{clips:2,tracks:2,keyframes:4});
});
