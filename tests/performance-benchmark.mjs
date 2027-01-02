// Compare static route entry on the same Chromium runner. Real Firebase,
// Google Maps and other external services are deliberately excluded.
// Synthetic invitation identity only. Never use a live invitation or account.
import {createServer} from "node:http";
import {readFile,stat,writeFile} from "node:fs/promises";
import {resolve,extname,sep} from "node:path";
import assert from "node:assert/strict";
import {chromium} from "playwright";
const current=process.cwd(),baseline=resolve(current,process.env.BASELINE_DIR||"benchmark-baseline");
const versions=[["before",baseline],["after",current]];
const fixtures=[["camera-entry","?camera=1#camera/ABCDEFGH","camera"],["studio","#planner","planner"],["home","#home","home"]];
const profiles=[["mobile",{width:390,height:844},true],["desktop",{width:1280,height:800},false]];
const types={".html":"text/html",".css":"text/css",".js":"text/javascript",".webp":"image/webp",".jpg":"image/jpeg",".svg":"image/svg+xml",".wav":"audio/wav"};
const stub='export const HOME_SLOTS=["heroDesktop","heroMobile","invitationCover"];export function startMedia(){};export function start(){}';
const servers=[];
async function serve(root){
 const server=createServer(async(req,res)=>{
  try{
   const pathname=new URL(req.url,"http://localhost").pathname;
   const file=resolve(root,"."+pathname);
   if(!file.startsWith(root+sep))throw Error("invalid path");
   res.setHeader("Content-Type",types[extname(file)]||"application/octet-stream");
   res.setHeader("Cache-Control","no-store");
   res.end(await readFile(file));
  }catch{res.statusCode=404;res.end();}
 });
 await new Promise(r=>server.listen(0,"127.0.0.1",r));servers.push(server);
 return "http://127.0.0.1:"+server.address().port+"/index.html";
}
const median=values=>[...values].sort((a,b)=>a-b)[Math.floor(values.length/2)];
const results=[];
let browser;
try{
 for(const [,root] of versions)await stat(resolve(root,"index.html"));
 browser=await chromium.launch({headless:true});
 const urls=Object.fromEntries(await Promise.all(versions.map(async([version,root])=>[version,await serve(root)])));
 for(const [profile,viewport,mobile] of profiles){
  for(const [route,hash,view] of fixtures){
   const samples={before:[],after:[]};
   // Alternate baseline and candidate to reduce runner drift. Timing is
   // informational; only deterministic image budgets are enforced.
   for(let run=0;run<3;run++)for(const [version,root] of run%2?versions.slice().reverse():versions){
    const context=await browser.newContext({viewport,hasTouch:mobile,isMobile:mobile,reducedMotion:"reduce"});
    try{
     const page=await context.newPage();
     const session=await context.newCDPSession(page);
     await session.send("Network.enable");
     await session.send("Network.setCacheDisabled",{cacheDisabled:true});
     await session.send("Network.emulateNetworkConditions",{offline:false,latency:80,downloadThroughput:200000,uploadThroughput:93750,connectionType:"cellular4g"});
     const url=urls[version],origin=new URL(url).origin;
     const photos=new Set(),requests=[];
     page.on("request",request=>{
      const uri=new URL(request.url());
      if(uri.origin!==origin)return;
      requests.push(uri.pathname);
      if(uri.pathname.startsWith("/assets/photos/"))photos.add(uri.pathname);
     });
     await page.route("**/*",route=>{
      const request=route.request(),uri=new URL(request.url());
      if(uri.origin!==origin)return route.abort();
      if(request.resourceType()==="script"&&!["/assets/app.js","/assets/camera-controls.js","/assets/invitation-return.js","/assets/wedding-music.js","/assets/wedding-entrance.js"].includes(uri.pathname))
       return route.fulfill({contentType:"text/javascript",body:stub});
      return route.continue();
     });
     await page.goto(url+hash,{waitUntil:"load",timeout:45000});
     await page.waitForFunction(view=>document.body.dataset.activeView===view,view);
     await page.waitForTimeout(500);
     const timing=await page.evaluate(()=>{
      const nav=performance.getEntriesByType("navigation")[0];
      const fcp=performance.getEntriesByName("first-contentful-paint")[0];
      return {domContentLoadedMs:Math.round(nav.domContentLoadedEventEnd),loadMs:Math.round(nav.loadEventEnd),firstContentfulPaintMs:fcp?Math.round(fcp.startTime):null};
     });
     let photoBytes=0;
     for(const file of photos)photoBytes+=(await stat(resolve(root,"."+file))).size;
     const sample={photoRequests:photos.size,photoBytes,localRequests:requests.length,photos:[...photos].map(x=>x.split("/").pop()).sort(),...timing};
     if(version==="after"&&route==="camera-entry")assert.deepEqual(sample.photos,["invitation-cover.webp"]);
     if(version==="after"&&route==="studio")assert.equal(sample.photoRequests,0);
     if(version==="after"&&route==="home")assert.ok(!sample.photos.includes("invitation-cover.webp"));
     samples[version].push(sample);
    }finally{await context.close();}
   }
   const summary=Object.fromEntries(Object.entries(samples).map(([version,items])=>[version,{
    photoRequests:median(items.map(x=>x.photoRequests)),photoBytes:median(items.map(x=>x.photoBytes)),
    localRequests:median(items.map(x=>x.localRequests)),loadMs:median(items.map(x=>x.loadMs)),
    domContentLoadedMs:median(items.map(x=>x.domContentLoadedMs)),
    firstContentfulPaintMs:items.every(x=>x.firstContentfulPaintMs!==null)?median(items.map(x=>x.firstContentfulPaintMs)):null
   }]));
   const result={profile,route,...summary,photoBytesAvoided:summary.before.photoBytes-summary.after.photoBytes,samples};
   results.push(result);
   console.log("BENCHMARK "+JSON.stringify({profile,route,...summary,photoBytesAvoided:result.photoBytesAvoided}));
  }
 }
 await writeFile(resolve(current,"benchmark-results.json"),JSON.stringify({method:"Local Chromium, 3 cold runs per version, 80ms latency, 200000 bytes/s download, 93750 bytes/s upload, synthetic feature modules, sample 500ms after load. Photo bytes are source file sizes, not measured network transfer. Timing is illustrative only.",baseline:"1fb7d236da778f77364dc669f15ada7d6eba20ed",results},null,2)+"\n");
}finally{
 if(browser)await browser.close();
 await Promise.all(servers.map(server=>new Promise(r=>server.close(r))));
}
