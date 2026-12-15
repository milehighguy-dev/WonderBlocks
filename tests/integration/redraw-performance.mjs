import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {createRequire} from 'node:module';
import {chromium} from 'playwright';
import {makePart} from '../../src/core/model.js';
import {addStorey} from '../../src/interiors/interior-storeys.js';

const {createServer}=createRequire(import.meta.url)('../../server.cjs'),server=createServer();
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
let browser;const errors=[],measurements={};
try{
 browser=await chromium.launch({headless:true,channel:existsSync(chromium.executablePath())?'chromium':'chrome',args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 const page=await browser.newPage({viewport:{width:1500,height:1000}});page.setDefaultTimeout(20000);page.on('pageerror',error=>errors.push(error.message));
 await page.goto('http://127.0.0.1:'+server.address().port);await page.waitForFunction(()=>!document.getElementById('scene-loading')?.open);
 await page.evaluate(async()=>{
  const T=await import('/vendor/three.module.js'),add=T.Object3D.prototype.add,before=T.Mesh.prototype.onBeforeRender;window.redrawAudit={shadows:0};
  T.Object3D.prototype.add=function(...children){const result=add.apply(this,children);if(!redrawAudit.assembly&&this.isGroup&&this.parent?.isScene&&children.some(c=>c.userData.partId))redrawAudit.assembly=this;return result;};
  T.Mesh.prototype.onBeforeRender=function(renderer,scene,camera,...args){
   if(!redrawAudit.renderer){Object.assign(redrawAudit,{renderer,scene});const shadow=renderer.shadowMap,render=shadow.render;shadow.render=function(...args){if(shadow.enabled&&(shadow.autoUpdate||shadow.needsUpdate))redrawAudit.shadows++;return render.apply(this,args);};}
   return before.call(this,renderer,scene,camera,...args);
  };
 });
 const settle=async()=>{await page.waitForFunction(()=>{const f=redrawAudit.renderer?.info.render.frame;if(f===undefined)return false;if(redrawAudit.lastFrame!==f){redrawAudit.lastFrame=f;redrawAudit.changedAt=performance.now();return false;}return performance.now()-redrawAudit.changedAt>180;});};
 const load=async(parts,name)=>{await page.locator('#file').setInputFiles({name:'redraw.building.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({format:'open-building-studio',version:1,name,parts}))});await page.waitForFunction(name=>document.getElementById('title').value===name&&!document.getElementById('scene-loading')?.open,name);await settle();};
 const stats=()=>page.evaluate(()=>({shadows:redrawAudit.shadows,frames:redrawAudit.renderer.info.render.frame}));
 const remember=()=>page.evaluate(()=>{redrawAudit.roots=new Map(redrawAudit.assembly.children.map(m=>[m.userData.partId,m]));});
 const changed=()=>page.evaluate(()=>redrawAudit.assembly.children.filter(m=>redrawAudit.roots.get(m.userData.partId)!==m).map(m=>m.userData.partId));
 const parts=Array.from({length:32},(_,i)=>makePart('block',{name:'Redraw block '+i,position:[i%8*4,0,Math.floor(i/8)*4],...(i<2?{assemblyId:'moving-pair',assemblyName:'Moving pair'}:{})}));
 await load(parts,'Redraw audit');await remember();const idle=await stats(),title=await page.locator('#title').boundingBox();await page.mouse.move(title.x+5,title.y+title.height/2);await settle();const idleStart=await stats();await page.mouse.move(title.x+title.width-5,title.y+title.height/2,{steps:20});await settle();const idleEnd=await stats();assert.equal(idleEnd.frames,idleStart.frames,'moving over the UI does not redraw the viewport');measurements.uiHoverFrames=idleEnd.frames-idleStart.frames;
 const searchBefore=await stats();await page.locator('#search').fill('Block');await settle();assert.equal((await stats()).frames,searchBefore.frames,'filtering the library does not redraw the scene');await page.locator('#search').fill('');await settle();measurements.librarySearchFrames=0;
 await page.getByRole('button',{name:'Redraw block 4',exact:true}).click();await settle();const selection=await stats();assert.equal(selection.shadows,idle.shadows,'selection does not refresh scene shadows');assert.deepEqual(await changed(),[]);
 await page.locator('#part-name').fill('Renamed without rebuild');await page.locator('#part-name').press('Tab');await settle();assert.equal((await stats()).shadows,selection.shadows,'renaming does not refresh scene shadows');assert.deepEqual(await changed(),[]);measurements.selectionAndRenameShadowUpdates=0;
 await page.getByRole('button',{name:'Select object group Moving pair',exact:true}).click();await remember();const beforeMove=await stats();await page.locator('#position-0').fill('3');await page.locator('#position-0').press('Tab');await settle();const moved=await changed();assert.deepEqual(new Set(moved),new Set(parts.slice(0,2).map(p=>p.id)),'group moves retain every unrelated scene model');assert.ok((await stats()).shadows>beforeMove.shadows,'geometry changes still refresh shadows');measurements.groupMove={rebuilt:moved.length,retained:parts.length-moved.length};

 // Models outside the main assembly are the active editor's source/preview roots.
 const editorRoots=()=>page.evaluate(()=>redrawAudit.scene.children.filter(g=>g!==redrawAudit.assembly).flatMap(g=>g.children.filter(m=>m.userData.partId).map(m=>m.uuid)).sort());
 const done=()=>page.locator('[data-context-action=cancel]').click();
 const room=makePart('interior',{name:'Cached rooms'});room.interior.rooms=[{id:'west',x:0,z:0,w:6,d:8},{id:'east',x:6,z:0,w:4,d:5}];room.interior.height=3;room.interior=addStorey(room.interior);
 await load([room],'Interior cache audit');await page.getByRole('button',{name:room.name,exact:true}).click();await settle();
 const materials=()=>page.evaluate(()=>{const result=[];redrawAudit.assembly.traverse(m=>{if(m.isMesh)result.push(...(Array.isArray(m.material)?m.material:[m.material]).map(mat=>mat.uuid));});return result;});
 const peekMaterials=await materials(),peekShadows=(await stats()).shadows;await page.locator('#part-name').fill('Renamed cached rooms');await page.locator('#part-name').press('Tab');await settle();assert.deepEqual(await materials(),peekMaterials,'an unchanged floor peek retains its materials');assert.equal((await stats()).shadows,peekShadows,'renaming a peeked interior does not rebuild its shadow view');measurements.unchangedPeekMaterialReplacements=0;
 await page.locator('#selection-action').click();const interior=page.getByRole('dialog',{name:'3D interior editor',exact:true});await interior.waitFor({state:'visible'});await settle();const roomRoots=await editorRoots();assert.ok(roomRoots.length);const roomShadows=(await stats()).shadows;const roomDimensions=page.locator('.floor-workspace [data-room-dimensions]');assert.equal(await roomDimensions.textContent(),'Width 6 m \u00b7 Depth 8 m');
 await interior.locator('[data-room]').selectOption('east');await settle();assert.equal(await roomDimensions.textContent(),'Width 4 m \u00b7 Depth 5 m');if(process.argv[2])await page.locator('.floor-workspace').screenshot({path:process.argv[2]});assert.deepEqual(await editorRoots(),roomRoots,'room selection retains the building and shell models');assert.equal((await stats()).shadows,roomShadows,'room handles do not trigger a shadow pass');
 await page.locator('.floor-workspace [data-floor]').selectOption(room.interior.storeys[0].id);await settle();assert.equal(await roomDimensions.textContent(),'Width 6 m \u00b7 Depth 8 m');assert.deepEqual(await editorRoots(),roomRoots,'switching floors reuses the models and only changes visibility');
 await interior.locator('[data-height=wallHeight]').fill('2.8');await interior.locator('[data-height=wallHeight]').press('Tab');await settle();assert.notDeepEqual(await editorRoots(),roomRoots,'real wall changes rebuild the editor model');await done();await settle();measurements.roomSelectionModelRebuilds=0;

 const platform=makePart('platform',{name:'Cached platform'}),first=platform.platform.sections[0];platform.platform.sections.push({...structuredClone(first),id:'second',x:first.x+first.width+3});
 await load([platform],'Platform cache audit');await page.getByRole('button',{name:platform.name,exact:true}).click();await page.locator('#selection-action').click();const deck=page.getByRole('dialog',{name:'Platform builder',exact:true});await deck.waitFor({state:'visible'});await settle();const deckRoots=await editorRoots(),deckShadows=(await stats()).shadows;assert.ok(deckRoots.length);
 await deck.locator('[data-sections] > button').nth(1).click();await deck.locator('[data-draw]').selectOption('route');await settle();assert.deepEqual(await editorRoots(),deckRoots,'section and tool selection retain the deck model');assert.equal((await stats()).shadows,deckShadows,'platform handles do not refresh shadows');
 await deck.locator('[data-width]').fill(String(first.width+1));await deck.locator('[data-width]').press('Tab');await settle();assert.notDeepEqual(await editorRoots(),deckRoots,'deck dimensions still rebuild geometry');await done();await settle();measurements.platformSelectionModelRebuilds=0;

 const highway=makePart('highway',{name:'Cached highway'}),other=makePart('highway',{name:'Neighbouring highway',position:[100,0,0]});
 await load([highway,other],'Highway cache audit');await page.getByRole('button',{name:highway.name,exact:true}).click();await page.locator('#selection-action').click();const road=page.getByRole('dialog',{name:'Highway builder',exact:true});await road.waitFor({state:'visible'});await settle();const roadRoots=await editorRoots(),roadShadows=(await stats()).shadows;assert.ok(roadRoots.length);
 await road.locator('[data-point]').selectOption('1');await settle();assert.deepEqual(await editorRoots(),roadRoots,'point selection does not rebuild this highway and its neighbours');assert.equal((await stats()).shadows,roadShadows,'highway point handles do not refresh shadows');
 const width=Number(await road.locator('[data-width]').inputValue());await road.locator('[data-width]').fill(String(width+1));await road.locator('[data-width]').press('Tab');await settle();assert.notDeepEqual(await editorRoots(),roadRoots,'road width changes still rebuild the highway');await done();measurements.highwaySelectionModelRebuilds=0;
 assert.deepEqual(errors,[]);console.log('PASS redraw quality audit: '+JSON.stringify(measurements));
}finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
