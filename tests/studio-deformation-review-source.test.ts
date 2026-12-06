import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { fingerprintStudioReviewMeshes } from '../src/studio-deformation-review-source.ts';
const hash='a'.repeat(64);
function mesh(positions:number[]){const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geometry.setIndex([0,1,2]);return new THREE.Mesh(geometry,new THREE.MeshBasicMaterial());}
test('fingerprints every base mesh in traversal order without mutating geometry',async()=>{
 const root=new THREE.Group(),first=mesh([0,0,0,1,0,0,0,1,0]),second=mesh([0,0,1,1,0,1,0,1,1]);root.add(first,second);
 const before=Array.from(first.geometry.getAttribute('position').array),result=await fingerprintStudioReviewMeshes(root,hash);
 assert.equal(result.length,2);assert.match(result[0]!.meshId,/walk0/);assert.match(result[1]!.meshId,/walk1/);
 assert.match(result[0]!.sourceGeometrySha256,/^[a-f0-9]{64}$/);assert.deepEqual(Array.from(first.geometry.getAttribute('position').array),before);
 first.geometry.dispose();second.geometry.dispose();(first.material as THREE.Material).dispose();(second.material as THREE.Material).dispose();
});
test('rejects invalid and incomplete mesh source inventories',async()=>{
 const root=new THREE.Group();root.add(mesh([0,0,0,1,0,0,0,1,0]));
 await assert.rejects(()=>fingerprintStudioReviewMeshes(root,'invalid'));await assert.rejects(()=>fingerprintStudioReviewMeshes(new THREE.Group(),hash));
 root.traverse(node=>{if(node instanceof THREE.Mesh){node.geometry.dispose();(node.material as THREE.Material).dispose();}});
});
