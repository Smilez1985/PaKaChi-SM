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
