import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {mkdtemp,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import {chromium} from 'playwright';
import {makePart} from '../../src/core/model.js';
import {addStorey,stairConnection} from '../../src/interiors/interior-storeys.js';
import {useProjectDownloads} from './project-downloads.mjs';

const {createServer}=createRequire(import.meta.url)('../../server.cjs'),server=createServer();
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const artifacts=await mkdtemp(path.join(process.argv[2]||tmpdir(),'wb-interior-stair-placement-'));
let browser;const errors=[];
try{
 browser=await chromium.launch({headless:true,channel:existsSync(chromium.executablePath())?'chromium':'chrome',args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 const page=await browser.newPage({viewport:{width:1440,height:1000},acceptDownloads:true});await useProjectDownloads(page);page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(15000);
 await page.goto('http://127.0.0.1:'+server.address().port);await page.waitForFunction(()=>!document.getElementById('scene-loading')?.open);
 const p=makePart('interior',{name:'Stair placement regression'});p.interior.height=3;p.interior.rooms[0].w=p.interior.rooms[0].d=12;p.interior=addStorey(p.interior);
 await page.locator('#file').setInputFiles({name:'stairs.building.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({format:'open-building-studio',version:1,name:'Interior stair placement',parts:[p]}))});await page.waitForFunction(()=>document.getElementById('title').value==='Interior stair placement'&&!document.getElementById('scene-loading')?.open);
 await page.evaluate(async()=>{const T=await import('/vendor/three.module.js'),before=T.Mesh.prototype.onBeforeRender,add=T.Object3D.prototype.add;window.stairTest={};T.Mesh.prototype.onBeforeRender=function(renderer,scene,camera,...args){if(renderer.domElement.parentElement?.id==='viewport')Object.assign(stairTest,{renderer,scene,camera});return before.call(this,renderer,scene,camera,...args);};T.Object3D.prototype.add=function(...children){const result=add.apply(this,children);if(children.some(c=>c.userData.routeControl))stairTest.routeRoot=this;return result;};});
 await page.locator('#scene-outline').getByRole('button',{name:p.name,exact:true}).click();await page.locator('#selection-action').click();
 const editor=page.getByRole('dialog',{name:'3D interior editor',exact:true});await editor.waitFor({state:'visible'});await editor.locator('[data-add-stairs]').click();await page.waitForFunction(()=>window.stairTest?.camera);
 const project=point=>page.evaluate(async point=>{const T=await import('/vendor/three.module.js'),v=new T.Vector3(...point).project(stairTest.camera),b=stairTest.renderer.domElement.getBoundingClientRect();return {x:b.left+(v.x+1)*b.width/2,y:b.top+(1-v.y)*b.height/2};},point);
 const preview=()=>page.evaluate(()=>{const root=stairTest.scene.children.find(m=>m.userData.interiorStairPlacementPreview),model=root?.children[0];let triangles=0,color;model?.traverse(m=>{if(m.isMesh){triangles+=(m.geometry.index?.count??m.geometry.attributes.position.count)/3;color=m.material.color.getHex();}});return {visible:root?.visible,valid:root?.userData.valid,children:root?.children.length,position:root?.position.toArray(),model:model?.uuid,triangles,color};});
 const start=await project([3,0,2]),far=await project([3,0,26]);await page.mouse.move(start.x,start.y);let ghost=await preview();assert.equal(ghost.visible,true);assert.equal(ghost.valid,true);assert.ok(ghost.triangles>8,'hover preview is a complete stair mesh, not a pointer marker');assert.equal(ghost.color,0x38dac4);const firstGhost=ghost.model;
 const shifted=await project([4,0,2]);await page.mouse.move(shifted.x,shifted.y);ghost=await preview();assert.equal(ghost.model,firstGhost,'moving the pointer reuses preview geometry');assert.ok(Math.abs(ghost.position[0]-4)<.001);
 await page.screenshot({path:path.join(artifacts,'basic-stair-hover-preview.png')});
 const outside=await project([13,0,6]);await page.mouse.move(outside.x,outside.y);ghost=await preview();assert.equal(ghost.valid,false);assert.equal(ghost.color,0xff7268);await page.mouse.click(outside.x,outside.y);assert.equal(await editor.isVisible(),true,'invalid preview cannot be placed');
 await page.keyboard.press('Escape');ghost=await preview();assert.equal(ghost.visible,false);assert.equal(ghost.children,0,'cancelling removes and disposes the preview');await editor.locator('[data-add-stairs]').click();
 await page.mouse.move(start.x,start.y);await page.mouse.down();await page.mouse.move(far.x,far.y,{steps:10});await page.mouse.up();
 await page.waitForFunction(()=>window.stairTest.routeRoot);
 assert.ok(Math.abs(Number(await page.locator('#route-rise').inputValue())-3.2)<.001,'drawing cannot fly through the upper floor');assert.ok(Number(await page.locator('#route-run').inputValue())<7,'long strokes are trimmed to the floor instead of creating a 24m flight');
 await page.screenshot({path:path.join(artifacts,'stairs-fit-upper-floor.png')});
 const run=await page.locator('#route-run').inputValue();await page.locator('#route-run').fill('25');await page.locator('#route-run').press('Tab');assert.equal(await page.locator('#route-run').inputValue(),run,'numeric edits cannot escape the room');
 await page.locator('.editing-context[data-mode=route] [data-context-action=done]').click();await editor.waitFor({state:'visible'});await page.locator('.editing-context[data-mode=interior] [data-context-action=done]').click();
 const download=page.waitForEvent('download');await page.locator('#save').click();const saved=JSON.parse(await readFile(await(await download).path(),'utf8')),part=(saved.project||saved).parts[0],s=part.interior.stairs[0],c=stairConnection(part.interior,s);assert.equal(c.reached,true);assert.ok(c.end.z<=12&&c.end.z>=0);assert.deepEqual(errors,[]);
 // A single click keeps the same basic shape and orientation shown on hover.
 await page.locator('#file').setInputFiles({name:'basic.building.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({format:'open-building-studio',version:1,name:'Basic stair placement',parts:[p]}))});await page.waitForFunction(()=>document.getElementById('title').value==='Basic stair placement'&&!document.getElementById('scene-loading')?.open);
 await page.locator('#scene-outline').getByRole('button',{name:p.name,exact:true}).click();await page.locator('#selection-action').click();await editor.locator('[data-add-stairs]').click();const basic=await project([3,0,2]);await page.mouse.move(basic.x,basic.y);await page.keyboard.press('q');assert.equal((await preview()).valid,true);await page.mouse.click(basic.x,basic.y);
 assert.equal(Number(await page.locator('#route-run').inputValue()),3);assert.equal(Number(await page.locator('#route-rise').inputValue()),1.5);assert.equal((await preview()).visible,false);await page.locator('.editing-context[data-mode=route] [data-context-action=done]').click();await editor.waitFor({state:'visible'});await page.locator('.editing-context[data-mode=interior] [data-context-action=done]').click();
 const basicDownload=page.waitForEvent('download');await page.locator('#save').click();const basicSaved=JSON.parse(await readFile(await(await basicDownload).path(),'utf8')),basicStair=(basicSaved.project||basicSaved).parts[0].interior.stairs[0];assert.ok(Math.abs(basicStair.angle-Math.PI/2)<.001);assert.equal(basicStair.route.segments[0].run,3);assert.equal(basicStair.route.segments[0].rise,1.5);
 // This start would leave the room if validated in the old south-facing frame.
 await page.locator('#file').setInputFiles({name:'north.building.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({format:'open-building-studio',version:1,name:'North stair placement',parts:[p]}))});await page.waitForFunction(()=>document.getElementById('title').value==='North stair placement'&&!document.getElementById('scene-loading')?.open);
 await page.locator('#scene-outline').getByRole('button',{name:p.name,exact:true}).click();await page.locator('#selection-action').click();await editor.locator('[data-add-stairs]').click();
 const northStart=await project([3,0,9]),northEnd=await project([3,0,-15]);await page.mouse.move(northStart.x,northStart.y);await page.keyboard.press('q');await page.keyboard.press('q');await page.mouse.down();await page.mouse.move(northEnd.x,northEnd.y,{steps:10});await page.mouse.up();assert.ok(Math.abs(Number(await page.locator('#route-rise').inputValue())-3.2)<.001,'a new heading is validated in its candidate frame');
 await page.locator('.editing-context[data-mode=route] [data-context-action=done]').click();await editor.waitFor({state:'visible'});await page.locator('.editing-context[data-mode=interior] [data-context-action=done]').click();
 const northDownload=page.waitForEvent('download');await page.locator('#save').click();const north=JSON.parse(await readFile(await(await northDownload).path(),'utf8')),northStair=(north.project||north).parts[0].interior.stairs[0];assert.ok(Math.abs(Math.abs(northStair.angle)-Math.PI)<.001);assert.equal(stairConnection(p.interior,northStair).reached,true);assert.deepEqual(errors,[]);
 console.log('PASS stair hover mesh, movement, valid/invalid colors, cancellation, click placement, rotation, optional dragging, live bounds and saved floor connection. Screenshots: '+artifacts);
}finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
