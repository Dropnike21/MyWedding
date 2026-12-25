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
}finally{if(browser)await browser.close();await new Promise(r=>server.close(r));}
