import * as T from '../../vendor/three.module.js';
import {partMatrix} from '../interiors/entrances.js';
import {neighborInteriorVolumes,prepareInteriorCuts} from '../interiors/interior-hull-cuts.js';
import {platformRailSpans} from './platform.js';

export function createPlatformPreviewKey(part,parts,mesh){
 const cuts=prepareInteriorCuts(parts);
 const clearances=[...neighborInteriorVolumes(part,parts,cuts)].map(v=>v.bounds?new T.Box3(new T.Vector3(v.bounds[0],v.bounds[2],v.bounds[4]),new T.Vector3(v.bounds[1],v.bounds[3],v.bounds[5])).applyMatrix4(v.frame):null);
 const bounds=mesh.userData.uncutBounds.clone();
 const round=n=>Math.round(n*1e6)/1e6;
 return {cuts,key(draft){
  const {position,rotation,...definition}=draft,matrix=partMatrix(draft),box=bounds.clone().applyMatrix4(matrix);
  if(draft.platform.supports)box.min.y=Math.min(box.min.y,0);
  // Yaw/translation ordinarily only change the root transform. Ground supports,
  // railing openings and intersecting room cuts really do change geometry.
  const rails=draft.platform.railing==='none'?null:platformRailSpans(draft,parts).map(edge=>edge.map(p=>p.toArray().map(round)));
  const touching=clearances.some(volume=>!volume||box.intersectsBox(volume));
  return JSON.stringify([definition,rotation[0],rotation[2],draft.platform.supports?position[1]:null,rails,touching?[position,rotation]:null]);
 }};
}
