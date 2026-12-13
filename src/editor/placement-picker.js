import * as T from '../../vendor/three.module.js';

// Placement only needs the nearest surface. Keep exact native raycasts (including
// foliage alpha tests), but stop before testing objects behind that surface.
export function createPlacementPicker(){
 let snapshots=[];
 const point=new T.Vector3();
 return (raycaster,roots,accept=()=>true)=>{
  snapshots=roots.map(root=>{
   root.updateWorldMatrix(true,false);
   const previous=snapshots.find(s=>s.root===root);
   if(previous&&previous.matrix.equals(root.matrixWorld))return previous;
   root.updateWorldMatrix(false,true);const entries=[];
   root.traverse(object=>{
    if(typeof object.raycast!=='function')return;
    // Custom raycasts can move geometry, notably camera-facing leaf patches.
    // Leave their own bounds and alpha handling in charge.
    let box=null;
    if(object.isMesh&&!object.isSkinnedMesh&&!object.isInstancedMesh&&object.raycast===T.Mesh.prototype.raycast){
     if(!object.geometry.boundingBox)object.geometry.computeBoundingBox();
     box=object.geometry.boundingBox.clone().applyMatrix4(object.matrixWorld);
    }
    entries.push({object,box});
   });
   return {root,matrix:root.matrixWorld.clone(),entries};
  });
  const candidates=[];
  for(const {entries} of snapshots)for(const entry of entries){
   if(!raycaster.layers.test(entry.object.layers)||!accept({object:entry.object}))continue;
   let distance=0;
   if(entry.box&&!entry.box.containsPoint(raycaster.ray.origin)){
    if(!raycaster.ray.intersectBox(entry.box,point))continue;
    distance=point.distanceTo(raycaster.ray.origin);
   }
   if(distance<=raycaster.far)candidates.push({...entry,distance});
  }
  candidates.sort((a,b)=>a.distance-b.distance);
  let closest=null;
  for(const candidate of candidates){
   if(closest&&candidate.distance>closest.distance+1e-7)break;
   const hits=[];candidate.object.raycast(raycaster,hits);
   for(const hit of hits)if(accept(hit)&&(!closest||hit.distance<closest.distance))closest=hit;
  }
  return closest;
 };
}
