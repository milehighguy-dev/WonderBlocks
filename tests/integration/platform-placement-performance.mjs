import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {chromium} from 'playwright';
import {makePart} from '../../src/core/model.js';
import {testStem} from '../flora-fixtures.js';

const {createServer}=createRequire(import.meta.url)('../../server.cjs'),server=createServer();
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));let browser;
try{
 browser=await chromium.launch({channel:'chrome',headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 const page=await browser.newPage({viewport:{width:1500,height:1000}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('http://127.0.0.1:'+server.address().port);await page.waitForFunction(()=>!document.getElementById('scene-loading')?.open);
 await page.evaluate(async()=>{
  const T=await import('/vendor/three.module.js'),add=T.Object3D.prototype.add,before=T.Mesh.prototype.onBeforeRender,cast=T.Mesh.prototype.raycast;
  window.placementAudit={casts:0};
  T.Object3D.prototype.add=function(...children){const result=add.apply(this,children);if(!placementAudit.assembly&&this.isGroup&&this.parent?.isScene&&children.some(c=>c.userData.partId))placementAudit.assembly=this;return result;};
  T.Mesh.prototype.onBeforeRender=function(renderer,scene,camera,...args){Object.assign(placementAudit,{renderer,scene,camera});return before.call(this,renderer,scene,camera,...args);};
  T.Mesh.prototype.raycast=function(...args){placementAudit.casts++;return cast.apply(this,args);};
 });
 const tree=makePart('flora',{name:'Large placement tree',flora:testStem(),scale:[40,40,40]});
 const project={format:'open-building-studio',version:1,name:'Platform hover audit',parts:[tree]};
 await page.locator('#file').setInputFiles({name:'placement.building.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(project))});
 await page.waitForFunction(()=>document.getElementById('title').value==='Platform hover audit'&&!document.getElementById('scene-loading')?.open&&window.placementAudit?.camera);
 await page.locator('#search').fill('Platform');await page.getByRole('button',{name:'Place Platform',exact:true}).click();
 const result=await page.evaluate(async()=>{
  const T=await import('/vendor/three.module.js'),a=placementAudit,canvas=a.renderer.domElement;
  const screen=point=>{const p=new T.Vector3(...point).project(a.camera),r=canvas.getBoundingClientRect();return {clientX:r.left+(p.x+1)*r.width/2,clientY:r.top+(1-p.y)*r.height/2};};
  const frame=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  const move=point=>canvas.dispatchEvent(new PointerEvent('pointermove',{...screen(point),bubbles:true,pointerId:1}));
  const ghost=()=>a.scene.children.find(g=>g.userData.partId&&g.userData.partId!==a.assembly.children[0].userData.partId);
  move([1,55,5]);await frame();const first=ghost();assertVisible(first);
  const geometries=[];first.traverse(m=>{if(m.isMesh)geometries.push(m.geometry.uuid);});
  let disposals=0;first.traverse(m=>{if(m.isMesh)m.geometry.addEventListener('dispose',()=>disposals++);});
  a.casts=0;for(let i=0;i<100;i++)move([1,55+i*.01,5]);const immediateCasts=a.casts;await frame();const burstCasts=a.casts;
  for(let i=0;i<8;i++){move([1,50+i,5]);await frame();}
  const last=ghost(),after=[];last.traverse(m=>{if(m.isMesh)after.push(m.geometry.uuid);});
  function assertVisible(root){if(!root?.visible)throw Error('The platform preview is not visible on the trunk.');}
  assertVisible(last);return {sameRoot:first===last,sameGeometry:JSON.stringify(geometries)===JSON.stringify(after),disposals,immediateCasts,burstCasts,meshCount:a.assembly.children.length};
 });
 assert.equal(result.sameRoot,true);assert.equal(result.sameGeometry,true);assert.equal(result.disposals,0,'hover does not dispose/rebuild deck geometry');
 assert.equal(result.immediateCasts,0,'pointer bursts are queued until the next frame');assert.ok(result.burstCasts>0&&result.burstCasts<10,'one placement update handles the entire pointer burst');
 assert.deepEqual(errors,[]);console.log('PASS platform placement hover: '+JSON.stringify(result));
}finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
