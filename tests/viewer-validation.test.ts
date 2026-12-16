import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {validateRenderableModel} from '../src/viewer.ts';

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

function animationRoot(){
 const root=new THREE.Group(),bone=new THREE.Bone();bone.name='RootBone';root.add(bone);return {root,bone};
}
test('animation validation accepts valid transform tracks and glTF cubic-spline payloads',()=>{
 const {root}=animationRoot();
 const linear=new THREE.VectorKeyframeTrack('RootBone.position',[0,1],[0,0,0,1,0,0]);
 const cubic=new THREE.VectorKeyframeTrack('RootBone.scale',[0,1],[0,0,0,1,1,1,1,1,1,2,2,2,2,2,2,0,0,0,3,3,3]);
 // CUBICSPLINE stores three value vectors per timestamp.
 cubic.values=new Float32Array(18);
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
