import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../vendor/three.module.js';
import {makePart,validateProject,mirrorPart,History} from '../src/core/model.js';
import {editMaterial,readMaterial} from '../src/editor/material-editing.js';
import {buildPart,disposePart} from '../src/core/geometry.js';
import {applySurface,surfaceTexture} from '../src/materials/surfaces.js';
import {selectSurface,paintSurface} from '../src/editor/surface-selection.js';
import {createSWBF2Package} from '../src/swbf2/export-swbf2.js';
import {testStem} from './flora-fixtures.js';
import {addFloraAsset} from '../src/flora/flora.js';

const project=parts=>({format:'open-building-studio',version:1,name:'Independent texture axes',parts});
const meshes=root=>{const result=[];root.traverse(m=>{if(m.isMesh&&m.material.map)result.push(m);});return result;};
const close=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-4,`${actual} != ${expected}`);

test('U/V scale only their own UV coordinates for bodies, roofs, routes, platforms, rooms and branches',()=>{
 for(const part of [makePart('block'),makePart('jp-half-roof'),makePart('stair-route'),makePart('platform'),makePart('interior'),makePart('highway'),makePart('flora',{flora:testStem()})]){
  editMaterial(part,'all',{preset:'stone',scale:.7});const before=buildPart(part,{collision:false});
  editMaterial(part,'all',{uScale:2,vScale:.5});const after=buildPart(part,{collision:false});
  try{const a=meshes(before),b=meshes(after);assert.equal(a.length,b.length,part.type);assert.ok(a.length,part.type);
   for(let j=0;j<a.length;j++){
    assert.deepEqual(b[j].geometry.attributes.position.array,a[j].geometry.attributes.position.array,part.type+' geometry is unchanged');
    const auv=a[j].geometry.attributes.uv,buv=b[j].geometry.attributes.uv;assert.equal(auv.count,buv.count);
    for(let i=0;i<auv.count;i++){close(buv.getX(i),auv.getX(i)*2);close(buv.getY(i),auv.getY(i)*.5);}
   }
  }finally{disposePart(before);disposePart(after);}
 }
});

test('each specialized UV mapper applies U/V after its original projection and does not alter shared textures',()=>{
 for(const attribute of ['floraBranchUV','aqueductUV','yavinTrimUV','roofUV','highwayRoadUV','buildingUV','highwayUV','routeUV']){
  const g=new T.PlaneGeometry(2,2).toNonIndexed(),count=g.attributes.position.count;
  g.setAttribute(attribute,new T.Float32BufferAttribute(Array.from({length:count},()=>attribute==='floraBranchUV'?[.2,1,2]:[.2,.7]).flat(),attribute==='floraBranchUV'?3:2));
  for(const suffix of ['U','V'])g.setAttribute(attribute.replace(/UV$/,suffix),new T.Float32BufferAttribute(Array.from({length:count},()=>suffix==='U'?[1,0,0]:[0,0,1]).flat(),3));
  for(const name of ['buildingUVAxes','highwayUVAxes','routeUVAxes'])g.setAttribute(name,new T.Float32BufferAttribute(Array.from({length:count},()=>[0,2]).flat(),2));
  const preset=attribute==='yavinTrimUV'?'yavin-bridge-trim':attribute==='highwayRoadUV'?'highway-asphalt-yellow':'stone',part=makePart('block',{surface:{preset,scale:1}}),root=new T.Group(),mat=new T.MeshStandardMaterial(),mesh=new T.Mesh(g,mat);if(attribute==='routeUV')mesh.userData.routeFloor=true;root.add(mesh);
  // The road mapper is intentionally selected by the highway texture family.
  try{applySurface(root,mat,part);const old=mesh.geometry.attributes.uv.array.slice();part.surface.uScale=3;part.surface.vScale=2;applySurface(root,mat,part);const uv=mesh.geometry.attributes.uv;for(let i=0;i<uv.count;i++){close(uv.getX(i),old[i*2]*3);close(uv.getY(i),old[i*2+1]*2);}assert.deepEqual(surfaceTexture(preset).repeat.toArray(),[1,1]);}
  finally{disposePart(root);}
 }
});

test('axis settings survive material changes, saving, mirror and undo across material targets',()=>{
 for(const [part,target] of [[makePart('block'),'all'],[makePart('platform'),'top'],[makePart('highway'),'road'],[makePart('interior'),'wall'],[makePart('stair-route'),'deck'],[makePart('flora',{flora:testStem()}),'bark']]){
  const p=project([part]),history=new History(p);editMaterial(part,target,{preset:'stone',scale:2,uScale:3,vScale:.5});history.push(p);
  editMaterial(part,target,{color:'#123456'});editMaterial(part,target,{preset:'brick'});editMaterial(part,target,{scale:1.5});history.push(p);
  assert.deepEqual(readMaterial(part,target),{color:'#123456',preset:'brick',scale:1.5,uScale:3,vScale:.5});
  assert.deepEqual(validateProject(JSON.parse(JSON.stringify(p))),p);assert.equal(readMaterial(mirrorPart(part),target).uScale,3);assert.equal(readMaterial(history.undo().parts[0],target).scale,2);
  for(const bad of [0,-1,9,Infinity,NaN,'2',null]){const invalid=structuredClone(p);editMaterial(invalid.parts[0],target,{uScale:bad});assert.throws(()=>validateProject(invalid),part.type+' rejects '+bad);}
 }
 const legacy=project([makePart('block',{surface:{preset:'stone',scale:2}})]);assert.deepEqual(validateProject(legacy),legacy);
});

test('selecting and repainting one surface preserves its axis scale and neighboring faces',()=>{
 const part=makePart('block',{surface:{preset:'stone',scale:1,uScale:2,vScale:3}}),root=buildPart(part,{collision:false});root.updateMatrixWorld(true);
 try{const hit=new T.Raycaster(new T.Vector3(0,.5,4),new T.Vector3(0,0,-1)).intersectObject(root,true)[0],selected=selectSurface(hit,root);assert.equal(selected.face.finish.uScale,2);assert.equal(selected.face.finish.vScale,3);paintSurface(part,selected.face,{uScale:4});assert.equal(part.faceFinishes[0].finish.vScale,3);assert.equal(part.surface.uScale,2);assert.deepEqual(validateProject(project([part])).parts[0],part);selected.geometry.dispose();}
 finally{disposePart(root);}
});

test('imported foliage uses private U/V repeats while retaining its alpha silhouette',()=>{
 const flora=testStem();addFloraAsset(flora,flora.branches[0].id,'yavin-branch-spray',.7);const part=makePart('flora',{flora});editMaterial(part,'leaf',{preset:'stone',scale:2,uScale:3,vScale:.5});const root=buildPart(part,{collision:false});
 try{const leaves=meshes(root).filter(m=>m.material.alphaMap);assert.ok(leaves.length);for(const leaf of leaves){assert.deepEqual(leaf.material.map.repeat.toArray(),[6,1]);assert.deepEqual(leaf.material.alphaMap.repeat.toArray(),[1,1]);}assert.deepEqual(surfaceTexture('stone').repeat.toArray(),[1,1]);}
 finally{disposePart(root);}
});

test('SWBF2 output retains independent UV scale and shares the original texture resource',()=>{
 const part=makePart('block',{surface:{preset:'stone',scale:1}}),settings={output:'object',includeCollision:false,aiNavigation:false,lowDetail:false,shadows:false},before=createSWBF2Package(project([part]),settings);part.surface.uScale=2;part.surface.vScale=3;const after=createSWBF2Package(project([part]),settings);
 function uvs(bytes){const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),out=[];function visit(start,end){for(let offset=start;offset<end;){const tag=new TextDecoder().decode(bytes.subarray(offset,offset+4)),size=view.getUint32(offset+4,true),begin=offset+8,stop=begin+size;if(tag==='UV0L'){const count=view.getUint32(begin,true);out.push(Array.from({length:count*2},(_,i)=>view.getFloat32(begin+4+i*4,true)));}else if(['HEDR','MSH2','MODL','GEOM','SEGM'].includes(tag))visit(begin,stop);offset=stop;}}visit(0,bytes.length);return out;}
 const a=uvs(before.files.get(before.manifest.asset.mesh)),b=uvs(after.files.get(after.manifest.asset.mesh));assert.ok(a.length);assert.equal(a.length,b.length);for(let j=0;j<a.length;j++)for(let i=0;i<a[j].length;i++)close(b[j][i],a[j][i]*(i%2?3:2));
 const textures=result=>[...result.files].filter(([name])=>name.endsWith('.tga'));assert.deepEqual(textures(after),textures(before));
});
