import {createServer} from "node:http";
import {readFile} from "node:fs/promises";
import {resolve,extname,sep} from "node:path";
import assert from "node:assert/strict";
import {chromium} from "playwright";
const root=process.cwd();
const types={".html":"text/html",".css":"text/css",".js":"text/javascript",".webp":"image/webp",".jpg":"image/jpeg",".svg":"image/svg+xml"};
const server=createServer(async(req,res)=>{
 try{
  const pathname=new URL(req.url,"http://localhost").pathname;
  const file=resolve(root,"."+pathname);
  if(!file.startsWith(root+sep))throw Error("invalid path");
  res.setHeader("Content-Type",types[extname(file)]||"application/octet-stream");
  res.end(await readFile(file));
 }catch{res.statusCode=404;res.end();}
});
await new Promise(r=>server.listen(0,"127.0.0.1",r));
const url="http://127.0.0.1:"+server.address().port+"/index.html";
let browser;
try{
 browser=await chromium.launch({headless:true});
 for(const viewport of [{width:1440,height:900},{width:1280,height:600},{width:1024,height:450},{width:390,height:700,touch:true},{width:844,height:390,touch:true},{width:640,height:350,touch:true}]){
  const {width,height,touch=false}=viewport;
  const context=await browser.newContext({viewport:{width,height},hasTouch:touch,isMobile:touch});
  const page=await context.newPage();
  // A local layout-only fixture: no authentication, no remote network, no live data.
  await page.route("**/*",route=>route.request().resourceType()==="script"||!route.request().url().startsWith("http://127.0.0.1:")?route.abort():route.continue());
  await page.goto(url);
  assert.equal(await page.locator('[data-view="planner"]').isVisible(),false,"Guest sees organizer navigation");
  assert.equal(await page.locator('[data-view="system"]').isVisible(),false,"Guest sees technical blueprint");
  const organizerEntry=page.locator('footer a.organizer-entry');
  assert.equal(await organizerEntry.isVisible(),true,"Organizer sign-in entry is missing");
  assert.equal(await organizerEntry.getAttribute("href"),"#planner");
  assert.ok((await organizerEntry.boundingBox()).height>=44,"Organizer entry touch target is too small");
  assert.equal(await page.locator('[data-view="home"]').isVisible(),true);
  assert.equal(await page.locator('[data-view="camera"]').isVisible(),true);
  await page.evaluate(()=>{
   document.body.dataset.activeView="planner";
   document.querySelectorAll(".view").forEach(el=>el.hidden=el.id!=="view-planner");
   const view=document.querySelector("#view-planner");
   view.classList.add("planner-authenticated");
   document.querySelector("#planner-access-gate").hidden=true;
   document.querySelector("#planner-secure-shell").hidden=false;
   document.querySelector("#planner-workspace").innerHTML='<div style="height:2200px">Synthetic layout test content</div>';
   const header=document.querySelector(".site-header");
   document.documentElement.style.setProperty("--site-nav-height",Math.ceil(header.getBoundingClientRect().height)+"px");
  });
  await page.waitForTimeout(650);
  const initial=await page.locator(".site-header").boundingBox();
  await page.evaluate(()=>{window.scrollTo({top:500,behavior:"instant"});document.body.classList.add("page-scrolled")});
  const header=await page.locator(".site-header").boundingBox();
  assert.ok(Math.abs(initial.height-header.height)<=1,"Header changes height at "+width+"x"+height);
  assert.ok(header.y>=-1&&header.y<=1,"Header lost its sticky position");
  if(!touch){
   const rail=page.locator(".planner-sidebar"),box=await rail.boundingBox();
   assert.ok(box.y>=header.height-1,"Sidebar overlaps header at "+width+"x"+height);
   assert.ok(box.y+box.height<=height+1,"Sidebar extends below viewport at "+width+"x"+height);
   await rail.evaluate(el=>el.scrollTop=el.scrollHeight);
   const item=await rail.locator('[data-planner-view="decisions"]').boundingBox();
   assert.ok(item.y>=box.y-1&&item.y+item.height<=box.y+box.height+1,"Last navigation item is not reachable");
  }else{
   const picker=await page.locator(".planner-mobile-section-picker").boundingBox();
   if(height>380)assert.ok(picker.y>=header.height-1,"Mobile picker overlaps header");
   assert.ok(header.height<height/2,"Header consumes too much of short viewport");
  }
  console.log("PASS",width+"x"+height,touch?"touch":"desktop");
  await context.close();
 }

 // Exercise actual media rendering and editor against synthetic local records.
 const mediaCode=(await readFile(resolve(root,"assets/wedding-media.js"),"utf8")).replace(/^import .*$/gm,"").replace(/^export\s+(?=(async\s+)?function|const|let)/gm,"");
 for(const width of [390,1024]){
  const page=await browser.newPage({viewport:{width,height:760}});
  await page.route("**/*",route=>route.request().resourceType()==="script"||!route.request().url().startsWith("http://127.0.0.1:")?route.abort():route.continue());
  await page.goto(url.replace("index.html","guest-details.html"));
  const result=await page.evaluate(async code=>{
   const records={attire1:{src:"assets/photos/our-story-formal.webp",caption:"Attire example",colors:""},palette:{src:"",caption:"Example palette",colors:"#AABBCC,#DDEEFF"}};
   const writes=[];
   const doc=(_,collection,slot)=>slot;
   const onSnapshot=(slot,cb)=>{cb({exists:()=>Boolean(records[slot]),data:()=>records[slot]});return()=>{}};
   const getDoc=async slot=>({data:()=>records[slot]});
   const setDoc=async(slot,value)=>{writes.push({slot,value});records[slot]=value;};
   const media=new Function("enableAppCheck","getWeddingClient","getFirestore","doc","onSnapshot","getDoc","setDoc","serverTimestamp",code+"\nreturn {startMedia,mountMediaEditor,compressImage,GUIDE_SLOTS};")(()=>{},()=>({app:{}}),()=>({}),doc,onSnapshot,getDoc,setDoc,()=>0);
   media.startMedia(media.GUIDE_SLOTS);
   const canvas=document.createElement("canvas");canvas.width=800;canvas.height=600;canvas.getContext("2d").fillRect(0,0,800,600);
   const blob=await new Promise(resolve=>canvas.toBlob(resolve,"image/png"));
   const compressed=await media.compressImage(new File([blob],"reference.png",{type:"image/png"}));
   const editor=document.createElement("section");editor.className="wedding-media-editor";document.body.appendChild(editor);
   await media.mountMediaEditor(editor,["palette"]);
   const picker=editor.querySelector('input[type="color"]');picker.value="#123456";
   [...editor.querySelectorAll("button")].find(x=>x.textContent==="Add color").click();
   [...editor.querySelectorAll("button")].find(x=>x.textContent==="Publish visual").click();
   await Promise.resolve();await Promise.resolve();
   return {visual:!document.getElementById("guest-visual-guide").hidden,attire:!document.querySelector('[data-media-slot="attire1"]').closest("figure").hidden,emptyAttire:document.querySelector('[data-media-slot="attire2"]').closest("figure").hidden,swatches:document.querySelector('[data-media-slot="palette"]').children.length,caption:document.querySelector('[data-media-caption="attire1"]').textContent,compressed:compressed.startsWith("data:image/jpeg;base64,")&&compressed.length<=180000,write:writes[0],overflow:document.documentElement.scrollWidth>innerWidth+1};
  },mediaCode);
  assert.ok(result.visual&&result.attire&&result.emptyAttire&&result.compressed);
  assert.equal(result.caption,"Attire example");
  assert.equal(result.swatches,3);
  assert.equal(result.write.slot,"palette");
  assert.equal(result.write.value.colors,"#AABBCC,#DDEEFF,#123456");
  assert.equal(result.overflow,false,"Guest guide exceeds viewport width");
  console.log("PASS visual guide",width);
  await page.close();
 }
}finally{if(browser)await browser.close();await new Promise(r=>server.close(r));}
