import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../vendor/three.module.js';
import {createPlacementPicker} from '../src/editor/placement-picker.js';
import {createPlatformPreviewKey} from '../src/platforms/platform-preview-key.js';
import {makePart} from '../src/core/model.js';
import {buildPart,disposePart} from '../src/core/geometry.js';

const visible=hit=>{for(let o=hit.object;o;o=o.parent)if(!o.visible)return false;return true;};
test('placement picking preserves exact native hits while avoiding occluded meshes',()=>{
 const scene=new T.Scene(),root=new T.Group(),material=new T.MeshBasicMaterial({side:T.DoubleSide});scene.add(root);
 for(let i=0;i<100;i++){const mesh=new T.Mesh(new T.CylinderGeometry(2,2,10,32),material);mesh.position.set(i%5*8,0,-Math.floor(i/5)*8);root.add(mesh);}
 scene.updateMatrixWorld(true);const pick=createPlacementPicker(),ray=new T.Raycaster(new T.Vector3(0,2,20),new T.Vector3(0,0,-1));
 const native=ray.intersectObject(root,true).find(visible),original=T.Mesh.prototype.raycast;let checked=0;
 T.Mesh.prototype.raycast=function(...args){checked++;return original.apply(this,args);};
 try{const hit=pick(ray,[root],visible);assert.equal(hit.object,native.object);assert.ok(hit.point.distanceTo(native.point)<1e-8);assert.deepEqual(hit.face.normal,native.face.normal);assert.equal(hit.faceIndex,native.faceIndex);assert.ok(checked<5,'occluded and off-ray trees are not triangle-tested');}
 finally{T.Mesh.prototype.raycast=original;}
 root.visible=false;assert.equal(pick(ray,[root],visible),null);root.visible=true;
 root.position.x=500;assert.equal(pick(ray,[root],visible),null,'moving a source updates cached bounds');
 disposePart(root);
});

test('placement respects custom camera-facing/alpha raycasts and near clipping',()=>{
 const root=new T.Group(),front=new T.Mesh(new T.BoxGeometry(),new T.MeshBasicMaterial());root.add(front);let cameraSeen;
 front.raycast=function(ray,hits){cameraSeen=ray.camera;};
 const back=new T.Mesh(new T.BoxGeometry(),new T.MeshBasicMaterial());back.position.z=-5;root.add(back);root.updateMatrixWorld(true);
 const ray=new T.Raycaster(new T.Vector3(0,0,10),new T.Vector3(0,0,-1),0,100);ray.camera=new T.PerspectiveCamera();
 const pick=createPlacementPicker();assert.equal(pick(ray,[root],visible).object,back);assert.equal(cameraSeen,ray.camera);
 ray.near=20;assert.equal(pick(ray,[root],visible),null);disposePart(root);
});

test('platform preview reuses geometry during translation/yaw but preserves height-dependent supports',()=>{
 const part=makePart('platform'),mesh=buildPart(part,{collision:false});
 try{const cache=createPlatformPreviewKey(part,[],mesh),key=cache.key(part),moved={...part,position:[5,30,-9],rotation:[0,Math.PI/2,0]};assert.equal(cache.key(moved),key);
  const supports={...part,platform:{...part.platform,supports:true},position:[0,20,0]};
  assert.equal(cache.key(supports),cache.key({...supports,position:[20,20,40],rotation:[0,1,0]}));
  assert.notEqual(cache.key(supports),cache.key({...supports,position:[0,21,0]}));
 }finally{disposePart(mesh);}
});

test('platform preview invalidates actual room cuts and railing openings',()=>{
 const part=makePart('platform',{position:[100,0,100]}),room=makePart('interior'),wall=makePart('block',{position:[-4.5,0,0],scale:[1,10,20]});
 const mesh=buildPart(part,{collision:false});
 try{const cache=createPlatformPreviewKey(part,[room,wall],mesh),away=cache.key(part);
  assert.equal(cache.key({...part,position:[110,0,100]}),away);
  const overlap={...part,position:[0,0,0]};assert.notEqual(cache.key(overlap),away);assert.notEqual(cache.key({...overlap,position:[.1,0,0]}),cache.key(overlap));
  const railCache=createPlatformPreviewKey(part,[wall],mesh);assert.notEqual(railCache.key({...part,position:[0,4,0]}),railCache.key({...part,position:[30,4,0]}));
 }finally{disposePart(mesh);}
});
