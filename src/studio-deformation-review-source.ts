import * as THREE from 'three';
import { collectClusterMeshInventory } from './cluster-inventory.ts';
import { fingerprintMeshGeometry } from './mesh-geometry-fingerprint.ts';
/** Fingerprints unposed base geometry without mutating the GLTF scene. */
export async function fingerprintStudioReviewMeshes(root:THREE.Object3D,sourceAssetSha256:string):Promise<{meshId:string;sourceGeometrySha256:string}[]>{
 const inventory=collectClusterMeshInventory(root,sourceAssetSha256);
 const pending:Array<Promise<{meshId:string;sourceGeometrySha256:string}>>=[];let index=0;
 root.traverse(node=>{
  if(!(node as THREE.Object3D&{isMesh?:boolean}).isMesh)return;
  const mesh=node as THREE.Mesh,source=inventory.meshes[index++],position=mesh.geometry.getAttribute('position');
  if(!source||!position||position.itemSize!==3||position.count!==source.vertexCount)throw new Error('Mesh-Geometrie stimmt nicht mit dem Quellinventar überein.');
  const values=new Float64Array(position.count*3);
  for(let vertex=0;vertex<position.count;vertex++){
   const x=position.getX(vertex),y=position.getY(vertex),z=position.getZ(vertex);
   if(![x,y,z].every(Number.isFinite))throw new Error('Mesh enthält ungültige Vertex-Koordinaten.');
   values[vertex*3]=x;values[vertex*3+1]=y;values[vertex*3+2]=z;
  }
  pending.push(fingerprintMeshGeometry(values).then(sourceGeometrySha256=>({meshId:source.id,sourceGeometrySha256})));
 });
 if(index!==inventory.meshes.length)throw new Error('Mesh-Inventar ist unvollständig.');
 return Promise.all(pending);
}
