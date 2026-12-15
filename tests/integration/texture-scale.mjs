import assert from 'node:assert/strict';
import {mkdir,readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {chromium} from 'playwright';
import {makePart} from '../../src/core/model.js';
import {useProjectDownloads} from './project-downloads.mjs';

const {createServer}=createRequire(import.meta.url)('../../server.cjs'),server=createServer();await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));let browser;
const artifacts=process.argv[2];if(artifacts)await mkdir(artifacts,{recursive:true});
try{
 browser=await chromium.launch({channel:'chrome',headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});const page=await browser.newPage({viewport:{width:1500,height:1000},acceptDownloads:true}),errors=[];await useProjectDownloads(page);page.on('pageerror',e=>errors.push(e.message));
 await page.goto('http://127.0.0.1:'+server.address().port);await page.waitForFunction(()=>!document.getElementById('scene-loading')?.open);
 await page.evaluate(async()=>{const T=await import('/vendor/three.module.js'),add=T.Object3D.prototype.add;window.textureAudit={};T.Object3D.prototype.add=function(...children){const result=add.apply(this,children);if(!textureAudit.assembly&&this.isGroup&&this.parent?.isScene&&children.some(c=>c.userData.partId))textureAudit.assembly=this;return result;};});
 const source=makePart('block',{name:'Texture scale subject',scale:[4,5,4],surface:{preset:'stone',scale:1}}),other=makePart('block',{name:'Unchanged neighbor',position:[8,0,0],surface:{preset:'stone',scale:1}}),project={format:'open-building-studio',version:1,name:'Texture axis regression',parts:[source,other]};
 const load=async p=>{await page.locator('#file').setInputFiles({name:'texture-axes.building.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(p))});await page.waitForFunction(name=>document.getElementById('title').value===name&&!document.getElementById('scene-loading')?.open,p.name);};
 const select=()=>page.locator('#scene-outline').getByRole('button',{name:source.name,exact:true}).click();
 const save=async()=>{const download=page.waitForEvent('download');await page.locator('#save').click();return JSON.parse(await readFile(await(await download).path(),'utf8'));};
 const field=async(selector,value)=>{await page.locator(selector).fill(String(value));await page.locator(selector).press('Tab');};
 await load(project);await select();await page.locator('[data-workspace-mode=material]').click();const material=page.locator('.material-workspace');
 await page.evaluate(id=>{const root=textureAudit.assembly.children.find(m=>m.userData.partId===id);textureAudit.neighbor=root;},other.id);
 assert.equal(await page.locator('#surface-scale-u').inputValue(),'1');assert.equal(await page.locator('#surface-scale-v').inputValue(),'1');
 await field('.material-workspace [data-texture-axis=uScale]',2);await field('.material-workspace [data-texture-axis=vScale]',.5);let saved=await save();assert.deepEqual(saved.parts[0].surface,{preset:'stone',scale:1,uScale:2,vScale:.5});assert.deepEqual(saved.parts[1].surface,other.surface);
 assert.equal(await page.evaluate(()=>textureAudit.neighbor===textureAudit.assembly.children.find(m=>m.userData.partId===textureAudit.neighbor.userData.partId)),true,'editing UV scale retains unrelated models');
 await page.locator('#undo').click();assert.equal(await page.locator('#surface-scale-v').inputValue(),'1');await page.locator('#redo').click();assert.equal(await page.locator('#surface-scale-v').inputValue(),'0.5');
 assert.equal(await material.locator('[data-texture-axis=uScale]').inputValue(),'2');assert.equal(await material.locator('[data-texture-axis=vScale]').inputValue(),'0.5');
 await field('.material-workspace [data-texture-axis=uScale]',3);await field('.material-workspace [data-material-scale]',2);saved=await save();assert.deepEqual(saved.parts[0].surface,{preset:'stone',scale:2,uScale:3,vScale:.5});
 await field('.material-workspace [data-texture-axis=vScale]',0);assert.equal(await material.locator('[data-texture-axis=vScale]').inputValue(),'0.5','invalid scale is restored');
 await material.getByRole('button',{name:'Reset U and V texture scales',exact:true}).click();
 assert.equal(await material.locator('[data-texture-axis=uScale]').inputValue(),'1');assert.equal(await material.locator('[data-texture-axis=vScale]').inputValue(),'1');assert.equal(await material.locator('[data-material-scale]').inputValue(),'2','axis reset leaves Overall unchanged');
 assert.deepEqual((await save()).parts[0].surface,{preset:'stone',scale:2,uScale:1,vScale:1});
 await page.locator('#undo').click();assert.equal(await material.locator('[data-texture-axis=uScale]').inputValue(),'3');assert.equal(await material.locator('[data-texture-axis=vScale]').inputValue(),'0.5','a single undo restores both axes');
 await page.locator('#redo').click();assert.equal(await material.locator('[data-texture-axis=uScale]').inputValue(),'1');assert.equal(await material.locator('[data-texture-axis=vScale]').inputValue(),'1');await page.locator('#undo').click();
 if(artifacts)await page.screenshot({path:artifacts+'/texture-axes-controls.png'});
 await load({...saved,name:'Reloaded texture axes'});await select();assert.equal(await material.locator('[data-texture-axis=uScale]').inputValue(),'3');assert.equal(await material.locator('[data-texture-axis=vScale]').inputValue(),'0.5');
 const plain=await page.evaluate(async()=>{const {createTextureScaleControls}=await import('/src/editor/texture-scale-controls.js');const label=document.createElement('label'),input=document.createElement('input');label.append(input);document.body.append(label);const controls=createTextureScaleControls(input,()=>{});controls.refresh({preset:'plain',scale:1});const disabled=[...label.parentElement.querySelectorAll('[data-texture-axis],.texture-scale-reset')].every(el=>el.disabled);label.parentElement.parentElement.remove();return disabled;});assert.equal(plain,true);
 assert.deepEqual(errors,[]);console.log('PASS texture U/V controls: adjacent inputs, independent edits, atomic reset preserving Overall, unchanged neighbor, undo/redo, validation, save and reload.');
}finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
