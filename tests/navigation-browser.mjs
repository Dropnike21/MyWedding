import {createServer} from "node:http";
import {readFile,mkdir} from "node:fs/promises";
import {resolve,extname,sep} from "node:path";
import assert from "node:assert/strict";
import {chromium} from "playwright";
const root=process.cwd();
const types={".html":"text/html",".css":"text/css",".js":"text/javascript",".webp":"image/webp",".jpg":"image/jpeg",".svg":"image/svg+xml",".wav":"audio/wav"};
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
    document.querySelector("#planner-secure-shell").removeAttribute("aria-hidden");
   document.querySelector("#planner-workspace").innerHTML='<div style="height:2200px">Synthetic layout test content</div>';
   const header=document.querySelector(".site-header");
   document.documentElement.style.setProperty("--site-nav-height",Math.ceil(header.getBoundingClientRect().height)+"px");
  });
  assert.equal(await page.locator('.studio-nav-group').count(),3);
  assert.equal(await page.locator('#planner-mobile-section option[value="visuals"]').textContent(),"Website images");
  assert.equal(await page.locator('[data-planner-view="visuals"]').count(),1);
  assert.equal(await page.locator('.planner-mode').getAttribute('role'),'status');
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

 // Request-count budget using the real app with local stub feature modules.
 // Fresh contexts avoid HTTP cache masking unnecessary image requests.
 for(const fixture of [{hash:"?camera=1#camera/ABCDEFGH",view:"camera",expected:"invitation-cover.webp"},{hash:"#planner",view:"planner",expected:null},{hash:"#home",view:"home",expected:"hero-desktop.webp"}]){
  const context=await browser.newContext({viewport:{width:1280,height:800},reducedMotion:"reduce"});
  const page=await context.newPage();
  const images=[],scripts=[];
  page.on("request",req=>{if(req.url().includes("/assets/photos/"))images.push(req.url().split("/").pop());if(req.resourceType()==="script")scripts.push(new URL(req.url()).pathname);});
  await page.route("**/*",route=>{
    const request=route.request();
    const uri=new URL(request.url());
    if(uri.origin!==new URL(url).origin)return route.abort();
    if(request.resourceType()==="script"&&!["/assets/app.js","/assets/camera-controls.js","/assets/invitation-return.js","/assets/wedding-music.js","/assets/wedding-entrance.js"].includes(uri.pathname)){
      return route.fulfill({contentType:"text/javascript",body:'export const HOME_SLOTS=["heroDesktop","heroMobile","invitationCover"];export function startMedia(){};export function start(){}'});
    }
    return route.continue();
  });
  await page.goto(url+fixture.hash);
  await page.waitForFunction(view=>document.body.dataset.activeView===view,fixture.view);
  if(fixture.expected)await page.waitForFunction(name=>[...document.images].some(img=>img.currentSrc.endsWith(name)&&img.complete&&img.naturalWidth>0),fixture.expected);
  await page.waitForTimeout(250);
  if(fixture.view==="camera"){
    assert.deepEqual([...new Set(images)],["invitation-cover.webp"],"Invitation must not fetch home photos");
    await page.waitForFunction(()=>document.querySelector("#camera-effects-grid").children.length>0);
    await page.waitForFunction(()=>performance.getEntriesByType("resource").some(x=>x.name.includes("guest-camera.js")));
    assert.ok(scripts.includes("/assets/camera-controls.js"));
    assert.ok(scripts.indexOf("/assets/camera-controls.js")<scripts.indexOf("/assets/guest-camera.js"));
  }else assert.ok(!scripts.includes("/assets/camera-controls.js"),"Noncamera route loaded capture controls");
  if(fixture.view==="planner")assert.equal(images.length,0,"Studio must not download guest-facing photos on entry");
  if(fixture.view==="home"){assert.ok(images.includes("hero-desktop.webp"));assert.ok(!images.includes("invitation-cover.webp"));}
  console.log("PASS resource budget",fixture.view,JSON.stringify([...new Set(images)]));
  if(fixture.view==="camera"){
    await page.evaluate(()=>location.hash="#home");
    await page.waitForFunction(()=>document.body.dataset.activeView==="home");
    await page.waitForFunction(()=>document.querySelector('[data-media-slot="heroDesktop"]').naturalWidth>0);
    assert.ok(await page.locator(".ambient-layer").count());
  }
  await context.close();
 }
 // Legacy invitation links continue to work without initializing the camera.
 {
  const page=await browser.newPage({viewport:{width:390,height:720},userAgent:"Mozilla/5.0 [FBAN/Messenger;FBAV/500.0]"});
  const scripts=[];
  page.on("request",req=>{if(req.resourceType()==="script")scripts.push(new URL(req.url()).pathname);});
  await page.route("**/*",route=>{
    const req=route.request(),uri=new URL(req.url());
    if(uri.origin!==new URL(url).origin)return route.abort();
    if(req.resourceType()==="script"&&!["/assets/app.js","/assets/invitation-return.js","/assets/wedding-music.js","/assets/wedding-entrance.js"].includes(uri.pathname))return route.fulfill({contentType:"text/javascript",body:'export function start(){}'});
    return route.continue();
  });
  await page.goto(url+"#camera/ABCDEFGH");
  await page.waitForURL("**/guest-details.html#ABCDEFGH");
  assert.ok(await page.locator("#book-cover").isVisible());
  assert.ok(!scripts.includes("/assets/guest-camera.js")&&!scripts.includes("/assets/camera-controls.js"));
  console.log("PASS legacy personalized link redirects to booklet");
  await page.close();
 }
 // Audio-only playback with a deterministic browser autoplay-policy simulation.
 {
  const context=await browser.newContext({viewport:{width:390,height:844},reducedMotion:"reduce"});
  await context.addInitScript(()=>{
   let paused=true;
   window.__musicAttempts=0;window.__musicAllowed=false;
   Object.defineProperty(HTMLMediaElement.prototype,"paused",{get(){return paused;}});
   Object.defineProperty(HTMLMediaElement.prototype,"src",{set(value){this.dataset.mockAudioSrc=value;},get(){return this.dataset.mockAudioSrc||"";}});
   HTMLMediaElement.prototype.play=function(){
    window.__musicAttempts++;
    if(!window.__musicAllowed)return Promise.reject(new DOMException("Autoplay blocked","NotAllowedError"));
    paused=false;this.dispatchEvent(new Event("playing"));return Promise.resolve();
   };
   HTMLMediaElement.prototype.pause=function(){paused=true;this.dispatchEvent(new Event("pause"));};
  });
  const page=await context.newPage(),requests=[];
  page.on("request",req=>requests.push(req.url()));
  await page.route("**/*",route=>{
   const req=route.request(),uri=new URL(req.url());
   if(uri.origin!==new URL(url).origin)return route.abort();
   if(req.resourceType()==="media")return route.abort();
   if(req.resourceType()==="script"&&!["/assets/app.js","/assets/invitation-return.js","/assets/wedding-music.js","/assets/wedding-entrance.js"].includes(uri.pathname))return route.fulfill({contentType:"text/javascript",body:'export const HOME_SLOTS=[];export function startMedia(){};export function start(){}'});
   return route.continue();
  });
  await page.goto(url+"#home");
  await page.waitForFunction(()=>window.__musicAttempts>=1);
  const toggle=page.locator(".wedding-music-floating");
  await page.waitForFunction(()=>document.querySelector(".wedding-music-floating").getAttribute("aria-checked")==="false");
  await page.evaluate(()=>{window.__musicAllowed=true;});
  await page.locator("#home-heading").click();
  await page.waitForFunction(()=>document.querySelector(".wedding-music-floating").getAttribute("aria-checked")==="true");
  await toggle.click();
  assert.equal(await toggle.getAttribute("aria-checked"),"false");
  const attempts=await page.evaluate(()=>window.__musicAttempts);
  await page.locator("#home-heading").click();
  assert.equal(await page.evaluate(()=>window.__musicAttempts),attempts);
  await page.goto(url.replace("index.html","guest-details.html")+"#ABCDEFGH");
  await page.waitForSelector(".booklet-music-toggle");
  assert.equal(await page.evaluate(()=>window.__musicAttempts),0);
  assert.equal(await page.locator(".booklet-music-toggle").getAttribute("aria-checked"),"false");
  await page.evaluate(()=>{window.__musicAllowed=true;});
  await page.locator(".booklet-music-toggle").click();
  await page.waitForFunction(()=>document.querySelector(".booklet-music-toggle").getAttribute("aria-checked")==="true");
  await page.goto(url+"#planner");
  await page.waitForFunction(()=>document.body.dataset.activeView==="planner");
  assert.equal(await page.evaluate(()=>window.__musicAttempts),0);
  assert.equal(await page.locator("#wedding-background-music").getAttribute("src"),null);
  assert.equal(await page.locator(".wedding-music-floating").isVisible(),false);
  assert.ok(!requests.some(r=>/youtube|doubleclick/i.test(r)));
  console.log("PASS music autoplay fallback, explicit pause, cross-page preference and Studio silence");
  await context.close();
 }
 // Decode the actual bundled recording and confirm it plays from a gesture.
 {
  const context=await browser.newContext({viewport:{width:390,height:844},reducedMotion:"reduce"});
  const page=await context.newPage();
  await page.route("**/*",route=>{
    const req=route.request(),uri=new URL(req.url());
    if(uri.origin!==new URL(url).origin)return route.abort();
    if(req.resourceType()==="script"&&!["/assets/app.js","/assets/invitation-return.js","/assets/wedding-music.js","/assets/wedding-entrance.js"].includes(uri.pathname))return route.fulfill({contentType:"text/javascript",body:'export const HOME_SLOTS=[];export function startMedia(){};export function start(){}'});
    return route.continue();
  });
  await page.goto(url+"#home");
  const toggle=page.locator(".wedding-music-floating");
  await page.waitForFunction(()=>document.querySelector(".wedding-music-floating").getAttribute("aria-checked")!=="true"||!document.getElementById("wedding-background-music").paused);
  if(await toggle.getAttribute("aria-checked")!=="true")await toggle.click();
  await page.waitForFunction(()=>{const a=document.getElementById("wedding-background-music");return !a.paused&&a.currentTime>.1&&a.duration===24;});
  assert.match(await page.locator("#wedding-background-music").getAttribute("src"),/wedding-instrumental\.wav/);
  await page.evaluate(()=>location.hash="#planner");
  await page.waitForFunction(()=>document.body.dataset.activeView==="planner"&&document.getElementById("wedding-background-music").paused);
  assert.equal(await toggle.isVisible(),false);
  console.log("PASS local audio decoding, playback and route pause");
  await context.close();
 }
 // Verify the guest booklet with a synthetic invitation and server response.
 if(process.env.BOOKLET_SCREENSHOTS)await mkdir(process.env.BOOKLET_SCREENSHOTS,{recursive:true});
 const guideCode=(await readFile(resolve(root,"assets/guest-details.js"),"utf8")).replace(/^import .*$/gm,"").replace("let authApi=null;","let authApi={setPersistence:async()=>{},browserLocalPersistence:{},signInAnonymously:async()=>{}};");
 for(const [width,height] of [[320,568],[390,844],[768,720],[1024,600],[1440,720],[1440,900]]){
  const page=await browser.newPage({viewport:{width,height},reducedMotion:"reduce"});
  await page.route("**/*",route=>(route.request().resourceType()==="script"&&!new URL(route.request().url()).pathname.endsWith("/wedding-entrance.js"))||!route.request().url().startsWith("http://127.0.0.1:")?route.abort():route.continue());
  await page.goto(url.replace("index.html","guest-details.html")+"#ABCDEFGH");
  assert.equal(await page.locator("#guest-details-status").getAttribute("data-wedding-loading"),"true");
  await page.evaluate(code=>{
   window.__guideWrites=[];
   let finish;
   window.__finishRsvp=()=>finish({data:{rsvp:"Yes",confirmedSeats:2}});
   const calls=name=>async payload=>{
    if(name==="getInvitationDetails")return {data:{partyLabel:"Sample Guest",invitedSeats:3,rsvp:"Pending",confirmedSeats:0}};
    if(name==="respondToInvitation"){window.__guideWrites.push(payload);return new Promise(resolve=>{finish=resolve;});}
    return {data:{}};
   };
   new Function("guestAccessConfig","getGuestClient","callGuestFunction","startPublicWedding","startMedia","GUIDE_SLOTS",code)({callableName:"redeemInvitation"},()=>({auth:{currentUser:{uid:"synthetic",isAnonymous:true}}}),calls,async()=>{},()=>{},[]);
  },guideCode);
  await page.waitForFunction(()=>!document.querySelector("#guest-guide-nav").hidden&&!document.querySelector("#guest-details-status").hasAttribute("data-wedding-loading"));
  assert.equal(await page.locator("#guest-details-status").getAttribute("data-wedding-loading"),null);
  async function verifyBookFrame(){
    const geometry=await page.evaluate(()=>{
      const bounds=sel=>document.querySelector(sel).getBoundingClientRect();
      const book=bounds("#booklet-spread"),nav=bounds("#booklet-navigation");
      const prev=bounds("#booklet-side-prev"),next=bounds("#booklet-side-next");
      return {viewport:innerHeight,bookTop:book.top,bookBottom:book.bottom,navBottom:nav.bottom,
        bodyHeight:document.documentElement.scrollHeight,bookCenter:(book.top+book.bottom)/2,
        prevCenter:(prev.top+prev.bottom)/2,nextCenter:(next.top+next.bottom)/2,
        leftError:Math.abs((prev.left+prev.right)/2-book.left),
        rightError:Math.abs((next.left+next.right)/2-book.right)};
    });
    assert.ok(geometry.bookTop>=0&&geometry.bookBottom<=geometry.viewport+1&&geometry.navBottom<=geometry.viewport+1,JSON.stringify(geometry));
    assert.ok(geometry.bodyHeight<=geometry.viewport+1,"Document scroll at "+width+"×"+height);
    assert.ok(Math.abs(geometry.prevCenter-geometry.bookCenter)<=2&&Math.abs(geometry.nextCenter-geometry.bookCenter)<=2,"Arrows not vertically centered");
    assert.ok(geometry.leftError<=2&&geometry.rightError<=2,"Arrows not anchored to book edges");
  }
  await verifyBookFrame();
  assert.ok(await page.locator("#book-cover").isVisible());
  assert.equal(await page.locator("#booklet-page-number").textContent(),"1 / 8");
  assert.ok(await page.locator("#booklet-prev").isDisabled());
  assert.equal(await page.locator("#guest-details-rsvp-form").isVisible(),false);
  assert.equal(await page.locator("#book-welcome img").getAttribute("src"),null);
  if(process.env.BOOKLET_SCREENSHOTS&&[390,1440].includes(width))await page.screenshot({path:resolve(process.env.BOOKLET_SCREENSHOTS,`${width}x${height}-cover.png`),fullPage:true,animations:"disabled"});
  await page.locator("#booklet-open").click();
  assert.ok(await page.locator("#book-welcome").isVisible());
  assert.equal(await page.locator("#booklet-page-number").textContent(),width>=900?"2–3 / 8":"2 / 8");
  assert.equal(await page.locator("#guest-details-party").textContent(),"For Sample Guest");
  assert.equal(await page.locator("#booklet-reserved-seats").textContent(),"3 seats");
  assert.ok(await page.locator("#book-welcome img").getAttribute("src"));
  assert.equal(await page.locator("#guest-essentials-section").isVisible(),width>=900);
  await verifyBookFrame();
  await page.locator("#book-welcome img").evaluate(img=>img.decode());
  if(process.env.BOOKLET_SCREENSHOTS&&[390,1440].includes(width))await page.screenshot({path:resolve(process.env.BOOKLET_SCREENSHOTS,`${width}x${height}-welcome.png`),fullPage:true,animations:"disabled"});
  await page.locator("#booklet-next").click();
  assert.equal(await page.locator("#booklet-page-number").textContent(),width>=900?"4–5 / 8":"3 / 8");
  await page.locator("#booklet-prev").click();
  assert.equal(await page.locator("#booklet-page-number").textContent(),width>=900?"2–3 / 8":"2 / 8");
  await page.locator("#booklet-contents summary").click();
  await page.locator('#guest-guide-nav [data-guide-section="guest-rsvp-section"]').click();
  assert.ok(await page.locator("#guest-details-rsvp-form").isVisible());
  await verifyBookFrame();
  const first=await page.locator('.guest-rsvp-options label').nth(0).boundingBox();
  const second=await page.locator('.guest-rsvp-options label').nth(1).boundingBox();
  assert.ok(Math.abs(first.y-second.y)<=2&&second.x>first.x,"RSVP choices should share a row");
  assert.ok(first.height>=44&&second.height>=44);
  assert.equal(await page.locator('#guest-guide-nav [data-guide-section="guest-rsvp-section"]').getAttribute("aria-current"),"page");
  if(process.env.BOOKLET_SCREENSHOTS&&[390,1440].includes(width))await page.screenshot({path:resolve(process.env.BOOKLET_SCREENSHOTS,`${width}x${height}-rsvp.png`),fullPage:true,animations:"disabled"});
  assert.equal(new URL(page.url()).hash,"#ABCDEFGH");
  assert.equal(await page.evaluate(()=>document.activeElement.id),"guest-rsvp-section");
  await page.locator('.guest-rsvp-options label').first().click();
  await page.locator("#guest-details-seat-select").selectOption("2");
  const button=page.locator('#guest-details-rsvp-form button[type="submit"]');
  assert.ok((await button.boundingBox()).height>=44);
  await button.click();
  await page.waitForFunction(()=>window.__guideWrites.length===1);
  assert.ok(await button.isDisabled());
  assert.equal(await button.textContent(),"Saving RSVP…");
  assert.ok(await page.locator("#guest-details-seat-select").isDisabled());
  assert.deepEqual(await page.evaluate(()=>window.__guideWrites),[{rsvp:"Yes",attendingSeats:2}]);
  await page.evaluate(()=>window.__finishRsvp());
  await page.waitForFunction(()=>document.querySelector("#guest-details-rsvp-status").dataset.feedback==="saved");
  assert.ok(await button.isEnabled());
  assert.match(await page.locator("#guest-details-rsvp-status").textContent(),/2 of 3 attending/);
  await verifyBookFrame();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false,"Guest guide overflow at "+width);
  await page.locator("#booklet-contents summary").click();
  await page.locator('#guest-guide-nav [data-guide-section="book-closing"]').click();
  assert.equal(await page.locator("#booklet-page-number").textContent(),"8 / 8");
  assert.ok(await page.locator("#booklet-next").isDisabled());
  assert.equal(await page.locator("#guest-details-camera-link").getAttribute("href"),"./index.html?camera=1#camera/ABCDEFGH");
  assert.ok(await page.getByRole("link",{name:"Visit wedding website"}).isVisible());
  if(process.env.BOOKLET_SCREENSHOTS&&[390,1440].includes(width))await page.screenshot({path:resolve(process.env.BOOKLET_SCREENSHOTS,`${width}x${height}-closing.png`),fullPage:true,animations:"disabled"});
  await page.locator('#book-closing [data-guide-section="guest-rsvp-section"]').click();
  assert.equal(await page.locator("#guest-details-seat-select").inputValue(),"2");
  if(width===390||width===1440&&height===900){
    // Simulate genuinely long configured instructions, not just a small
    // placeholder. Every word must remain reachable without document scroll.
    await page.evaluate(()=>{
      document.dispatchEvent(new CustomEvent("wedding:public-details",{detail:{guestGuide:{reminders:("Please allow time for travel and check your reserved seats. ").repeat(100)+"END OF REMINDERS"}}}));
    });
    await page.locator("#booklet-contents summary").click();
    await page.locator('#guest-guide-nav [data-guide-section="book-details"]').click();
    const longPage=page.locator("#book-details .booklet-page-content");
    const hint=page.locator("#book-details .booklet-scroll-hint");
    await hint.waitFor({state:"visible"});
    assert.match(await longPage.getAttribute("aria-label"),/Scroll within this page/);
    assert.ok(await longPage.evaluate(el=>el.scrollHeight>el.clientHeight+3));
    await verifyBookFrame();
    await longPage.evaluate(el=>{el.scrollTop=el.scrollHeight;});
    await hint.waitFor({state:"hidden"});
    assert.ok(await longPage.evaluate(el=>{
      const last=el.querySelector(".guest-guide-grid article:last-child p");
      return last.textContent.endsWith("END OF REMINDERS")&&last.getBoundingClientRect().bottom<=el.getBoundingClientRect().bottom+2;
    }),"Last configured instruction must be reachable");
    await verifyBookFrame();
    // Leave this spread entirely, then return and verify its scroll resets.
    await page.locator("#booklet-next").click();
    await page.locator("#booklet-contents summary").click();
    await page.locator('#guest-guide-nav [data-guide-section="book-details"]').click();
    await hint.waitFor({state:"visible"});
    assert.equal(await longPage.evaluate(el=>el.scrollTop),0);
    await page.locator("#booklet-contents summary").click();
    await page.locator('#guest-guide-nav [data-guide-section="guest-rsvp-section"]').click();
    console.log("PASS long page content remains reachable",width,height);
  }
  if(width===390){
    await page.emulateMedia({reducedMotion:"no-preference"});
    await page.locator("#booklet-next").click();
    await page.waitForSelector(".booklet-turn-leaf",{state:"attached",timeout:1500});
    assert.equal(await page.locator(".booklet-turn-leaf").getAttribute("aria-hidden"),"true");
    assert.equal(await page.locator(".booklet-turn-leaf .booklet-turn-front").count(),1);
    assert.equal(await page.locator(".booklet-turn-leaf .booklet-turn-back").count(),1);
    assert.equal(await page.locator(".booklet-turn-leaf [id],.booklet-turn-leaf [data-media-slot],.booklet-turn-leaf [name]").count(),0);
    await page.waitForSelector(".booklet-turn-leaf",{state:"detached"});
  }
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false,"Booklet overflow at "+width);
  console.log("PASS viewport-fit booklet and RSVP",width,height);
  await page.close();
 }
 // Real return navigation with synthetic private codes; no live Firebase.
 {
  const helper=await readFile(resolve(root,"assets/invitation-return.js"),"utf8");
  const context=await browser.newContext({viewport:{width:390,height:844},reducedMotion:"reduce"});
  const page=await context.newPage();
  await page.route("**/*",route=>{
    const req=route.request(),uri=new URL(req.url());
    if(uri.origin!==new URL(url).origin)return route.abort();
    if(req.resourceType()==="script"&&!["/assets/app.js","/assets/invitation-return.js","/assets/wedding-music.js","/assets/wedding-entrance.js","/assets/camera-controls.js"].includes(uri.pathname))
      return route.fulfill({contentType:"text/javascript",body:'export function start(){};export const HOME_SLOTS=[];export function startMedia(){}'});
    return route.continue();
  });
  const booklet=url.replace("index.html","guest-details.html");
  await page.goto(booklet+"#ABCDEFGH");
  await page.evaluate(()=>window.WeddingInvitationReturn.remember("ABCDEFGH"));
  await page.goto(url+"#home");
  assert.equal(new URL(page.url()).hash,"#home");
  await page.locator('[data-view="camera"]').click();
  await page.waitForURL("**/guest-details.html#ABCDEFGH");
  await page.goto(url+"#home");
  await page.locator('.hero-copy [data-go="camera"]').click();
  await page.waitForURL("**/guest-details.html#ABCDEFGH");
  await page.goto(url+"?camera=1#camera/ABCDEFGH");
  await page.waitForFunction(()=>document.body.dataset.activeView==="camera");
  await page.evaluate(()=>history.replaceState(null,"",location.pathname+location.search+"#camera"));
  await page.reload();
  await page.waitForFunction(()=>document.body.dataset.activeView==="camera");
  await page.evaluate(()=>{
    document.querySelector("#camera-gate-wrap").hidden=true;
    document.querySelector("#camera-session").hidden=false;
    document.body.classList.add("camera-session-active");
    window.__holdReturn=event=>event.preventDefault();
    document.addEventListener("wedding:invitation-return-request",window.__holdReturn);
  });
  const back=page.locator("#camera-invitation-return");
  assert.ok(await back.isVisible());
  assert.ok((await back.boundingBox()).height>=44);
  await back.click();
  assert.equal(new URL(page.url()).hash,"#camera");
  await page.evaluate(()=>document.removeEventListener("wedding:invitation-return-request",window.__holdReturn));
  await back.click();
  await page.waitForURL("**/guest-details.html#ABCDEFGH");
  // A new tab without an opener must not inherit another guest's code.
  const fresh=await context.newPage();
  await fresh.goto(booklet);
  await fresh.addScriptTag({content:helper});
  assert.equal(await fresh.evaluate(()=>window.WeddingInvitationReturn.get()),"");
  await fresh.close();
  console.log("PASS same-tab return from home and immersive camera");
  await context.close();
 }
 // Venue prototype: run the actual SVG editor with no Firebase or guest data.
 for(const width of [1440,390]){
  const page=await browser.newPage({viewport:{width,height:900},reducedMotion:"reduce"});
  await page.route("**/*",route=>{
    const req=route.request(),uri=new URL(req.url());
    if(uri.origin!==new URL(url).origin)return route.abort();
    if(req.resourceType()==="script"&&!uri.pathname.startsWith("/assets/venue-"))return route.abort();
    return route.continue();
  });
  await page.goto(url);
  await page.evaluate(async()=>{
    document.body.dataset.activeView="planner";
    document.querySelectorAll(".view").forEach(el=>el.hidden=el.id!=="view-planner");
    document.querySelector("#view-planner").classList.add("planner-authenticated");
    document.querySelector("#planner-access-gate").hidden=true;
    document.querySelector("#planner-secure-shell").hidden=false;
    document.querySelector("#planner-secure-shell").removeAttribute("aria-hidden");
    const mod=await import("/assets/venue-editor.js");
    window.__savedVenue=null;
    window.__venue=mod.mountVenueEditor(document.querySelector("#planner-workspace"),{save:async plan=>{window.__savedVenue=plan;},status:"Synthetic cloud draft"});
  });
  await page.locator('[data-add="round"]').click();
  assert.equal(await page.locator('[data-canvas] [data-seat]').count(),8);
  const before=await page.evaluate(()=>window.__venue.getPlan().floors[0].objects[0]);
  await page.locator('[data-object-form] [name="w"]').fill("1.8");
  await page.locator('[data-object-form] [name="capacity"]').fill("10");
  await page.locator('[data-object-form] button[type="submit"]').click();
  const after=await page.evaluate(()=>window.__venue.getPlan().floors[0].objects[0]);
  assert.equal(after.w,1.8);assert.equal(after.seats.length,10);assert.deepEqual(after.seats.slice(0,8),before.seats);
  assert.equal(await page.locator('[data-canvas] [data-seat]').count(),10);
  await page.locator('[data-action="save"]').click();
  await page.waitForFunction(()=>window.__savedVenue?.floors[0].objects[0].seats.length===10);
  assert.ok(await page.locator('[data-action="save"]').isDisabled());
  assert.match(await page.locator("[data-save-status]").textContent(),/draft saved/);
  await page.evaluate(async()=>{const mod=await import("/assets/venue-editor.js");window.__venue=mod.mountVenueEditor(document.querySelector("#planner-workspace"),{initialPlan:window.__savedVenue,save:async()=>{throw Error("Another organizer saved a newer draft.");}});});
  assert.equal(await page.locator('[data-canvas] [data-seat]').count(),10);
  await page.locator('[data-canvas] [data-object]').first().dispatchEvent("keydown",{key:"Enter"});
  await page.locator('[data-object-form] [name="w"]').fill("2");
  await page.locator('[data-object-form] button[type="submit"]').click();
  await page.locator('[data-action="save"]').click();
  await page.waitForFunction(()=>document.querySelector("[data-status]").textContent.includes("newer draft"));
  assert.equal(await page.evaluate(()=>window.__venue.getPlan().floors[0].objects[0].w),2);
  assert.ok(await page.locator('[data-action="save"]').isEnabled());
  await page.locator('[data-action="duplicate"]').click();
  assert.equal(await page.locator('[data-canvas] [data-object]').count(),2);
  await page.locator('[data-action="undo"]').click();
  assert.equal(await page.locator('[data-canvas] [data-object]').count(),1);
  await page.locator('[data-action="redo"]').click();
  assert.equal(await page.locator('[data-canvas] [data-object]').count(),2);
  await page.locator('[data-add="banquet"]').click();
  await page.locator('[name="arrangement"]').selectOption("sides");
  for(let i=0;i<4;i++)await page.locator('[name="side'+i+'"]').fill(String([6,6,1,1][i]));
  await page.locator('[data-object-form] button[type="submit"]').click();
  assert.equal(await page.evaluate(()=>window.__venue.getPlan().floors[0].objects.at(-1).seats.length),14);
  await page.locator('[data-action="add-floor"]').click();
  await page.locator('[data-add="stairs"]').click();
  assert.equal(await page.evaluate(()=>window.__venue.getPlan().floors.length),2);
  assert.equal(await page.locator('[data-canvas] [data-object]').count(),1);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false,"Venue workspace overflows "+width);
  await page.close();
  console.log("PASS venue geometry editor",width);
 }
 // Interactive draft seating: synthetic parties only.
 for(const width of [1440,390]){
  const page=await browser.newPage({viewport:{width,height:900},reducedMotion:"reduce"});
  await page.route("**/*",route=>{
    const req=route.request(),uri=new URL(req.url());
    if(uri.origin!==new URL(url).origin)return route.abort();
    if(req.resourceType()==="script"&&!uri.pathname.startsWith("/assets/venue-"))return route.abort();
    return route.continue();
  });
  await page.goto(url);
  await page.evaluate(async()=>{
    document.body.dataset.activeView="planner";
    document.querySelectorAll(".view").forEach(el=>el.hidden=el.id!=="view-planner");
    document.querySelector("#view-planner").classList.add("planner-authenticated");
    document.querySelector("#planner-access-gate").hidden=true;
    document.querySelector("#planner-secure-shell").hidden=false;
    document.querySelector("#planner-secure-shell").removeAttribute("aria-hidden");
    const mod=await import("/assets/venue-editor.js");
    window.__venue=mod.mountVenueEditor(document.querySelector("#planner-workspace"),{
      guests:[{id:"g1",name:"Example Family",seats:3,rsvp:"Yes",confirmed:2},{id:"g2",name:"Example Friend",seats:1,rsvp:"Pending"}],
      save:async(plan,assignments)=>{window.__savedAssignments=assignments;window.__savedGeometry=plan;}
    });
  });
  await page.locator('[data-add="round"]').click();
  await page.locator('[data-action="seating"]').click();
  await page.locator("[data-party]").selectOption("g1");
  await page.locator("[data-select-seat]").first().click();
  await page.locator('[data-action="assign-seat"]').click();
  assert.equal(await page.evaluate(()=>window.__venue.getAssignments().length),1);
  await page.locator('[data-action="assign-party"]').click();
  assert.equal(await page.evaluate(()=>window.__venue.getAssignments().length),3);
  await page.locator("[data-party]").selectOption("g2");
  await page.locator("[data-select-seat]").first().click();
  assert.ok(await page.locator('[data-action="assign-seat"]').isDisabled());
  await page.locator("[data-select-seat]").nth(3).click();
  await page.locator('[data-action="assign-seat"]').click();
  assert.equal(await page.evaluate(()=>window.__venue.getAssignments().length),4);
  assert.match(await page.locator("[data-seating-summary]").textContent(),/4 \/ 8 seats assigned/);
  await page.locator('[data-action="delete"]').click();
  assert.equal(await page.locator('[data-canvas] [data-object]').count(),1);
  assert.match(await page.locator("[data-status]").textContent(),/missing assigned seat/);
  await page.locator('[name="capacity"]').fill("2");
  await page.locator('[data-object-form] button[type="submit"]').click();
  assert.equal(await page.locator('[data-canvas] [data-seat]').count(),8);
  await page.locator('[data-action="release-seat"]').click();
  assert.equal(await page.evaluate(()=>window.__venue.getAssignments().length),3);
  await page.locator('[data-action="undo"]').click();
  assert.equal(await page.evaluate(()=>window.__venue.getAssignments().length),4);
  await page.locator('[data-action="save"]').click();
  await page.waitForFunction(()=>window.__savedAssignments?.length===4);
  assert.equal(await page.evaluate(()=>Object.hasOwn(window.__savedGeometry,"assignments")),false);
  await page.close();
  console.log("PASS draft seating assignment and removal protection",width);
 }
 // Guest-profile and venue designer share the same stable seat IDs.
 {
  const page=await browser.newPage({viewport:{width:390,height:844},reducedMotion:"reduce"});
  await page.route("**/*",route=>{
    const req=route.request(),uri=new URL(req.url());
    if(uri.origin!==new URL(url).origin)return route.abort();
    if(req.resourceType()==="script"&&!uri.pathname.startsWith("/assets/venue-"))return route.abort();
    return route.continue();
  });
  await page.goto(url);
  await page.evaluate(async()=>{
    document.body.dataset.activeView="planner";
    document.querySelectorAll(".view").forEach(el=>el.hidden=el.id!=="view-planner");
    document.querySelector("#view-planner").classList.add("planner-authenticated");
    document.querySelector("#planner-access-gate").hidden=true;
    document.querySelector("#planner-secure-shell").hidden=false;
    document.querySelector("#planner-secure-shell").removeAttribute("aria-hidden");
    const m=await import("/assets/venue-model.js?v=4");
    const editor=await import("/assets/venue-editor.js"),panel=await import("/assets/venue-guest-panel.js");
    const plan=m.createPlan();plan.floors[0].objects.push(m.createObject("round",4,4,{label:"Family",capacity:4}));
    const guests=[{id:"family",name:"Example Family",seats:2,table:"Family",rsvp:"Yes",confirmed:2},{id:"friend",name:"Example Friend",seats:1,table:"Family",rsvp:"Pending"}];
    window.__draft={plan,assignments:[],dirty:false};
    const host=document.querySelector("#planner-workspace");
    window.__showEditor=()=>editor.mountVenueEditor(host,{initialPlan:window.__draft.plan,assignments:window.__draft.assignments,guests,legacyTables:[{name:"Family"}],onChange:(p,a)=>{window.__draft.plan=p;window.__draft.assignments=a;window.__draft.dirty=true;}});
    window.__showGuest=()=>panel.mountGuestSeatPanel(host,{plan:window.__draft.plan,assignments:window.__draft.assignments,guest:guests[0],guests,isDirty:()=>window.__draft.dirty,onChange:a=>{window.__draft.assignments=a;window.__draft.dirty=true;},save:async()=>{window.__draft.dirty=false;}});
    window.__showGuest();
  });
  await page.locator("[data-choices] input").nth(0).check();
  await page.locator("[data-choices] input").nth(1).check();
  await page.locator("[data-apply]").click();
  assert.match(await page.locator("[data-locations]").textContent(),/Family · 1, 2/);
  await page.locator("[data-save]").click();
  await page.waitForFunction(()=>document.querySelector("[data-feedback]").textContent.includes("saved"));
  await page.evaluate(()=>window.__showEditor());
  await page.locator('[data-migration] summary').click();
  await page.locator('[data-action="migration-preview"]').click();
  assert.match(await page.locator("[data-migration-results]").textContent(),/1 seats can be allocated/);
  assert.equal(await page.evaluate(()=>window.__draft.assignments.length),2,"Preview must not assign seats");
  page.once("dialog",d=>d.accept());
  await page.locator('[data-action="migration-apply"]').click();
  assert.equal(await page.evaluate(()=>window.__draft.assignments.length),3);
  await page.locator('[data-canvas] [data-object]').first().dispatchEvent("keydown",{key:"Enter"});
  await page.locator('[name="label"]').fill("Renamed family table");
  await page.locator('[data-object-form] button[type="submit"]').click();
  await page.evaluate(()=>window.__showGuest());
  assert.match(await page.locator("[data-locations]").textContent(),/Renamed family table · 1, 2/);
  assert.ok(await page.locator("[data-choices] input").nth(2).isDisabled());
  assert.equal(await page.locator("[data-choices] input:checked").count(),2);
  await page.locator("[data-choices] input").nth(0).uncheck();
  await page.locator("[data-apply]").click();
  await page.evaluate(()=>window.__showEditor());
  assert.equal(await page.evaluate(()=>window.__draft.assignments.length),2);
  await page.close();
  console.log("PASS bidirectional draft guest seating and migration preview");
 }
 // Direct architectural tools, presets and floor transfers.
 {
  const page=await browser.newPage({viewport:{width:1440,height:900},reducedMotion:"reduce"});
  await page.route("**/*",route=>{
    const req=route.request(),uri=new URL(req.url());
    if(uri.origin!==new URL(url).origin)return route.abort();
    if(req.resourceType()==="script"&&!uri.pathname.startsWith("/assets/venue-"))return route.abort();
    return route.continue();
  });
  await page.goto(url);
  await page.evaluate(async()=>{
    document.body.dataset.activeView="planner";
    document.querySelectorAll(".view").forEach(el=>el.hidden=el.id!=="view-planner");
    document.querySelector("#view-planner").classList.add("planner-authenticated");
    document.querySelector("#planner-access-gate").hidden=true;
    document.querySelector("#planner-secure-shell").hidden=false;
    document.querySelector("#planner-secure-shell").removeAttribute("aria-hidden");
    const m=await import("/assets/venue-model.js?v=5"),editor=await import("/assets/venue-editor.js");
    const plan=m.createPlan(),o=m.createObject("round",7,5,{w:1.8,capacity:10});plan.floors[0].objects.push(o);
    const upper=m.createFloor("Upper floor",12,9);plan.floors.push(upper);
    window.__initialSeat=o.seats[0].id;window.__upper=upper.id;
    window.__venue=editor.mountVenueEditor(document.querySelector("#planner-workspace"),{initialPlan:plan,assignments:[{guestId:"g1",seatId:o.seats[0].id}],guests:[{id:"g1",name:"Example Family",seats:1,rsvp:"Yes",confirmed:1}]});
  });
  await page.locator('[data-canvas]').scrollIntoViewIfNeeded();
  async function clickPlan(x,y){
    const p=await page.locator("[data-canvas]").evaluate((svg,[x,y])=>{const p=svg.createSVGPoint();p.x=x;p.y=y;const screen=p.matrixTransform(svg.getScreenCTM());return {x:screen.x,y:screen.y};},[x,y]);
    await page.mouse.click(p.x,p.y);
  }
  await page.locator('[data-action="wall-tool"]').click();
  await clickPlan(1,1);await clickPlan(5,1);
  const wall=await page.evaluate(()=>window.__venue.getPlan().floors[0].objects.find(o=>o.type==="wall"));
  assert.equal(wall.w,4);assert.equal(wall.h,.2);assert.equal(wall.angle,0);
  await page.locator('[data-action="measure-tool"]').click();
  await clickPlan(1,2);await clickPlan(4,6);
  assert.match(await page.locator("[data-status]").textContent(),/5.00 m/);
  assert.equal(await page.locator("[data-measure-guide]").count(),1);
  await page.locator('[data-action="measure-tool"]').click();
  await page.locator('[data-canvas] [data-object]').first().dispatchEvent("keydown",{key:"Enter"});
  page.once("dialog",d=>d.accept("Large round 10"));
  await page.locator('[data-action="save-preset"]').click();
  assert.equal(await page.evaluate(()=>window.__venue.getPlan().presets.length),1);
  await page.locator("[data-preset]").click();
  assert.equal(await page.evaluate(()=>window.__venue.getPlan().floors[0].objects.filter(o=>o.type==="round").length),2);
  assert.ok(await page.evaluate(()=>window.__venue.getPlan().floors[0].objects.at(-1).seats.every(s=>s.id!==window.__initialSeat)));
  await page.locator('[data-canvas] [data-object]').first().dispatchEvent("keydown",{key:"Enter"});
  await page.locator('[data-target-floor]').selectOption(await page.evaluate(()=>window.__upper));
  await page.locator('[data-action="move-floor"]').click();
  assert.equal(await page.evaluate(()=>window.__venue.getPlan().floors[1].objects[0].seats[0].id),await page.evaluate(()=>window.__initialSeat));
  assert.equal(await page.evaluate(()=>window.__venue.getAssignments().length),1);
  await page.locator('[data-action="undo"]').click();
  assert.equal(await page.evaluate(()=>window.__venue.getPlan().floors[1].objects.length),0);
  await page.close();
  console.log("PASS wall drawing, metric measurement, furniture presets and floor transfer");
 }
 // Canvas manipulation: real pointer handles, group actions and advisory warnings.
 {
  const page=await browser.newPage({viewport:{width:1440,height:900},reducedMotion:"reduce"});
  await page.route("**/*",route=>{
    const req=route.request(),uri=new URL(req.url());
    if(uri.origin!==new URL(url).origin)return route.abort();
    if(req.resourceType()==="script"&&!uri.pathname.startsWith("/assets/venue-"))return route.abort();
    return route.continue();
  });
  await page.goto(url);
  await page.evaluate(async()=>{
    document.body.dataset.activeView="planner";
    document.querySelectorAll(".view").forEach(el=>el.hidden=el.id!=="view-planner");
    document.querySelector("#view-planner").classList.add("planner-authenticated");
    document.querySelector("#planner-access-gate").hidden=true;
    document.querySelector("#planner-secure-shell").hidden=false;
    document.querySelector("#planner-secure-shell").removeAttribute("aria-hidden");
    const m=await import("/assets/venue-model.js?v=6"),editor=await import("/assets/venue-editor.js");
    const plan=m.createPlan(),f=plan.floors[0];
    f.objects.push(m.createObject("rectangle",5,4,{label:"Family",w:2,h:1,capacity:6}),m.createObject("round",8,6,{label:"Friends"}),m.createObject("stage",14.5,8,{w:3,h:2}));
    window.__seatIds=f.objects[0].seats.map(s=>s.id);
    window.__venue=editor.mountVenueEditor(document.querySelector("#planner-workspace"),{initialPlan:plan,assignments:[{guestId:"g1",seatId:window.__seatIds[0]}],guests:[{id:"g1",name:"Example guest",seats:1,rsvp:"Yes"}]});
  });
  const canvas=page.locator("[data-canvas]");
  const objects=canvas.locator("[data-object]");
  await objects.first().dispatchEvent("keydown",{key:"Enter"});
  await canvas.scrollIntoViewIfNeeded();
  async function dragHandle(kind,x,y){
    const handle=canvas.locator('[data-handle="'+kind+'"]');
    const box=await handle.boundingBox();
    assert.ok(box,"Selected object must expose "+kind+" handle");
    const end=await canvas.evaluate((svg,[x,y])=>{const p=svg.createSVGPoint();p.x=x;p.y=y;const s=p.matrixTransform(svg.getScreenCTM());return {x:s.x,y:s.y};},[x,y]);
    await page.mouse.move(box.x+box.width/2,box.y+box.height/2);
    await page.mouse.down();await page.mouse.move(end.x,end.y,{steps:5});await page.mouse.up();
  }
  await dragHandle("resize",6.5,4.75);
  let o=await page.evaluate(()=>window.__venue.getPlan().floors[0].objects[0]);
  assert.ok(Math.abs(o.w-3)<.11&&Math.abs(o.h-1.5)<.11,JSON.stringify(o));
  assert.deepEqual(o.seats.map(s=>s.id),await page.evaluate(()=>window.__seatIds));
  await dragHandle("rotate",7,4);
  o=await page.evaluate(()=>window.__venue.getPlan().floors[0].objects[0]);assert.equal(o.angle,90);
  assert.equal(await page.evaluate(()=>window.__venue.getAssignments().length),1);
  await page.locator('[data-action="multi"]').click();
  await objects.nth(1).dispatchEvent("keydown",{key:"Enter"});
  assert.match(await page.locator("[data-properties]").textContent(),/2 objects selected/);
  await page.locator('[data-action="align-y"]').click();
  assert.deepEqual(await page.evaluate(()=>window.__venue.getPlan().floors[0].objects.slice(0,2).map(o=>o.y)),[5,5]);
  await page.locator('[data-action="group-copy"]').click();
  assert.equal(await objects.count(),5);
  assert.equal(await page.evaluate(()=>window.__venue.getAssignments().length),1);
  await page.locator('[data-action="undo"]').click();
  assert.equal(await objects.count(),3);
  await page.locator('[data-action="warnings"]').click();
  assert.match(await page.locator("[data-layout-warnings]").textContent(),/Stage may extend outside the floor/);
  await page.close();
  console.log("PASS canvas resize, rotation, multi-select and layout diagnostics");
 }
 // Per-floor tracing reference: local raster import, calibration and undo.
 {
  const page=await browser.newPage({viewport:{width:1440,height:900},reducedMotion:"reduce"});
  await page.route("**/*",route=>{
    const req=route.request(),uri=new URL(req.url());
    if(uri.origin!==new URL(url).origin)return route.abort();
    if(req.resourceType()==="script"&&!uri.pathname.startsWith("/assets/venue-"))return route.abort();
    return route.continue();
  });
  await page.goto(url);
  const png=await page.evaluate(async()=>{
    document.body.dataset.activeView="planner";
    document.querySelectorAll(".view").forEach(el=>el.hidden=el.id!=="view-planner");
    document.querySelector("#view-planner").classList.add("planner-authenticated");
    document.querySelector("#planner-access-gate").hidden=true;
    document.querySelector("#planner-secure-shell").hidden=false;
    document.querySelector("#planner-secure-shell").removeAttribute("aria-hidden");
    const m=await import("/assets/venue-model.js?v=7"),editor=await import("/assets/venue-editor.js");
    const plan=m.createPlan(),f=plan.floors[0];f.objects.push(m.createObject("round",4,4,{capacity:6}));
    plan.floors.push(m.createFloor("Upper floor",10,10));window.__original=structuredClone(f.objects[0]);window.__floorIds=plan.floors.map(f=>f.id);
    window.__venue=editor.mountVenueEditor(document.querySelector("#planner-workspace"),{initialPlan:plan,assignments:[{guestId:"g1",seatId:f.objects[0].seats[0].id}],guests:[{id:"g1",name:"Example guest",seats:1}]});
    const c=document.createElement("canvas");c.width=600;c.height=400;const ctx=c.getContext("2d");ctx.fillStyle="white";ctx.fillRect(0,0,600,400);ctx.strokeStyle="black";ctx.lineWidth=5;ctx.strokeRect(25,25,550,350);return c.toDataURL("image/png").split(",")[1];
  });
  await page.locator('[data-action="reference-panel"]').click();
  await page.locator("[data-reference-file]").setInputFiles({name:"test-plan.png",mimeType:"image/png",buffer:Buffer.from(png,"base64")});
  await page.waitForSelector("[data-reference-image]");
  await page.waitForFunction(()=>document.querySelector("[data-reference-status]").textContent.includes("Reference imported"));
  assert.match(await page.locator("[data-reference-image]").getAttribute("href"),/^data:image\/jpeg;base64,/);
  assert.equal(await page.evaluate(()=>window.__venue.getPlan().floors[0].reference.width),15);
  await page.locator("[data-known-distance]").fill("6");
  await page.locator('[data-action="reference-calibrate"]').click();
  const canvas=page.locator("[data-canvas]");
  async function clickPlan(x,y){
    const p=await canvas.evaluate((svg,[x,y])=>{const p=svg.createSVGPoint();p.x=x;p.y=y;const s=p.matrixTransform(svg.getScreenCTM());return {x:s.x,y:s.y};},[x,y]);
    await page.mouse.click(p.x,p.y);
  }
  await clickPlan(2,2);await clickPlan(6,2);
  const state=await page.evaluate(()=>window.__venue.getPlan().floors[0]);
  assert.ok(state.reference.calibrated);assert.ok(Math.abs(state.reference.width-22.5)<.5);
  assert.equal(state.width,15);assert.deepEqual(state.objects[0],await page.evaluate(()=>window.__original));
  assert.equal(await page.evaluate(()=>window.__venue.getAssignments().length),1);
  await page.locator('[data-reference-form] [name="opacity"]').fill(".25");
  await page.locator('[data-reference-form] button[type="submit"]').click();
  assert.equal(await page.locator("[data-reference-image]").getAttribute("opacity"),"0.25");
  await page.locator('[data-reference-form] [name="visible"]').uncheck();
  await page.locator('[data-reference-form] button[type="submit"]').click();
  assert.equal(await page.locator("[data-reference-image]").count(),0);
  await page.locator('[data-action="undo"]').click();
  assert.equal(await page.locator("[data-reference-image]").count(),1);
  await page.locator("[data-floor]").selectOption(await page.evaluate(()=>window.__floorIds[1]));
  assert.equal(await page.locator("[data-reference-image]").count(),0);
  await page.locator("[data-floor]").selectOption(await page.evaluate(()=>window.__floorIds[0]));
  assert.equal(await page.locator("[data-reference-image]").count(),1);
  page.once("dialog",d=>d.accept());
  await page.locator('[data-action="reference-remove"]').click();
  assert.equal(await page.locator("[data-reference-image]").count(),0);
  assert.equal(await page.evaluate(()=>window.__venue.getAssignments().length),1);
  await page.locator('[data-action="undo"]').click();
  assert.equal(await page.locator("[data-reference-image]").count(),1);
  await page.close();
  console.log("PASS private blueprint image import, metric calibration, opacity, floors and undo");
 }
 // Named alternatives: independent geometry/seat snapshots and stale revision handling.
 for(const width of [1440,390]){
  const page=await browser.newPage({viewport:{width,height:900},reducedMotion:"reduce"});
  await page.route("**/*",route=>{
    const req=route.request(),uri=new URL(req.url());
    if(uri.origin!==new URL(url).origin)return route.abort();
    if(req.resourceType()==="script"&&!uri.pathname.startsWith("/assets/venue-"))return route.abort();
    return route.continue();
  });
  await page.goto(url);
  await page.evaluate(async()=>{
    document.body.dataset.activeView="planner";
    document.querySelectorAll(".view").forEach(el=>el.hidden=el.id!=="view-planner");
    document.querySelector("#view-planner").classList.add("planner-authenticated");
    document.querySelector("#planner-access-gate").hidden=true;
    document.querySelector("#planner-secure-shell").hidden=false;
    document.querySelector("#planner-secure-shell").removeAttribute("aria-hidden");
    const m=await import("/assets/venue-model.js?v=7"),editor=await import("/assets/venue-editor.js");
    const plan=m.createPlan(),table=m.createObject("round",4,4,{label:"Family",capacity:6});plan.floors[0].objects.push(table);
    const assignments=[{guestId:"g1",seatId:table.seats[0].id}],saved=new Map();
    window.__alternatives=saved;
    window.__venue=editor.mountVenueEditor(document.querySelector("#planner-workspace"),{initialPlan:plan,assignments,guests:[{id:"g1",name:"Example guest",seats:1,rsvp:"Yes"}],save:async()=>{},alternatives:{
      list:async()=>[...saved].map(([id,v])=>({id,name:v.name,revision:v.revision})),
      save:async(id,name,p,a,revision)=>{if((saved.get(id)?.revision||0)!==revision)throw Error("Another organizer changed this alternative.");saved.set(id,structuredClone({name,plan:p,assignments:a,revision:revision+1}));return revision+1;},
      load:async(id,revision)=>{const v=saved.get(id);if(!v||v.revision!==revision)throw Error("This alternative changed.");return structuredClone(v);}
    }});
  });
  await page.locator('[data-action="alternatives-panel"]').click();
  await page.waitForFunction(()=>!document.querySelector("[data-alternative-slot]").disabled);
  await page.locator("[data-alternative-name]").fill("Round reception");
  await page.locator('[data-action="alternative-save"]').click();
  await page.waitForFunction(()=>document.querySelector("[data-alternative-status]").textContent.includes("Alternative saved"));
  assert.equal(await page.evaluate(()=>window.__alternatives.size),1);
  assert.equal(await page.evaluate(()=>window.__venue.getAssignments().length),1);
  assert.equal(await page.evaluate(()=>window.__venue.getPlan().floors[0].objects.length),1);
  await page.locator('[data-add="banquet"]').click();
  await page.locator("[data-alternative-slot]").selectOption("layout-2");
  await page.locator("[data-alternative-name]").fill("Banquet reception");
  await page.locator('[data-action="alternative-save"]').click();
  await page.waitForFunction(()=>window.__alternatives.size===2&&!document.querySelector("[data-alternative-slot]").disabled);
  assert.equal(await page.evaluate(()=>window.__alternatives.get("layout-1").plan.floors[0].objects.length),1);
  assert.equal(await page.evaluate(()=>window.__alternatives.get("layout-2").plan.floors[0].objects.length),2);
  await page.locator("[data-alternative-slot]").selectOption("layout-1");
  page.once("dialog",d=>d.dismiss());
  await page.locator('[data-action="alternative-restore"]').click();
  assert.equal(await page.evaluate(()=>window.__venue.getPlan().floors[0].objects.length),2);
  page.once("dialog",d=>d.accept());
  await page.locator('[data-action="alternative-restore"]').click();
  await page.waitForFunction(()=>document.querySelector("[data-alternative-status]").textContent.includes("Alternative restored"));
  assert.equal(await page.evaluate(()=>window.__venue.getPlan().floors[0].objects.length),1);
  assert.equal(await page.evaluate(()=>window.__venue.getAssignments().length),1);
  assert.ok(await page.locator('[data-action="save"]').isEnabled());
  await page.locator('[data-action="undo"]').click();
  assert.equal(await page.evaluate(()=>window.__venue.getPlan().floors[0].objects.length),2);
  // Concurrent update: the old slot revision must never overwrite a newer copy.
  await page.evaluate(()=>{window.__alternatives.get("layout-1").revision++;});
  await page.locator("[data-alternative-name]").fill("Stale overwrite");
  page.once("dialog",d=>d.accept());
  await page.locator('[data-action="alternative-save"]').click();
  await page.waitForFunction(()=>document.querySelector("[data-alternative-status]").textContent.includes("Another organizer"));
  assert.equal(await page.evaluate(()=>window.__alternatives.get("layout-1").name),"Round reception");
  assert.equal(await page.evaluate(()=>window.__venue.getPlan().floors[0].objects.length),2);
  await page.locator('[data-action="alternative-refresh"]').click();
  await page.waitForFunction(()=>!document.querySelector("[data-alternative-slot]").disabled);
  assert.ok(await page.locator('[data-action="alternative-save"]').isEnabled());
  await page.close();
  console.log("PASS independent layout alternatives, restore, undo and conflict protection",width);
 }
 // Owner approval UI: synthetic callable responses only; approved seat
 // display remains independent from edits to the working draft.
 {
  const page=await browser.newPage({viewport:{width:390,height:844},reducedMotion:"reduce"});
  await page.route("**/*",route=>{
    const req=route.request(),uri=new URL(req.url());
    if(uri.origin!==new URL(url).origin)return route.abort();
    if(req.resourceType()==="script"&&!uri.pathname.startsWith("/assets/venue-"))return route.abort();
    return route.continue();
  });
  await page.goto(url);
  await page.evaluate(async()=>{
    document.body.dataset.activeView="planner";
    document.querySelectorAll(".view").forEach(el=>el.hidden=el.id!=="view-planner");
    document.querySelector("#view-planner").classList.add("planner-authenticated");
    document.querySelector("#planner-access-gate").hidden=true;
    document.querySelector("#planner-secure-shell").hidden=false;
    document.querySelector("#planner-secure-shell").removeAttribute("aria-hidden");
    const m=await import("/assets/venue-model.js?v=7"),mod=await import("/assets/venue-approval.js"),panel=await import("/assets/venue-guest-panel.js");
    const plan=m.createPlan(),o=m.createObject("round",4,4,{label:"Family",capacity:4});plan.floors[0].objects.push(o);
    const guest={id:"g1",name:"Example family",seats:2,rsvp:"Yes",confirmed:2};
    const approved={revision:1,plan:structuredClone(plan),assignments:[{guestId:"g1",seatId:o.seats[0].id}]};
    window.__reviewBlocked=true;window.__stale=false;window.__revision=0;window.__publishCount=0;
    const host=document.querySelector("#planner-workspace"),approvalHost=document.createElement("div"),guestHost=document.createElement("div");host.replaceChildren(approvalHost,guestHost);
    window.__approval=mod.mountVenueApproval(approvalHost,{getSavedRevision:()=>window.__revision,run:async payload=>{
      if(payload.action==="preview")return {draftRevision:payload.draftRevision,approvedRevision:1,token:"a".repeat(64),canPublish:!window.__reviewBlocked,blockCount:window.__reviewBlocked?1:0,warningCount:0,summary:{assigned:2,capacity:4,confirmed:2},issues:window.__reviewBlocked?[{severity:"block",name:"Example family",message:"Confirmed seats missing"}]:[]};
      if(window.__stale)throw Error("Guest records changed.");
      if(payload.reviewToken!=="a".repeat(64)||payload.confirmed!==true)throw Error("Invalid confirmation");
      window.__publishCount++;return {revision:2};
    }});
    panel.mountGuestSeatPanel(guestHost,{approved,plan,assignments:[{guestId:"g1",seatId:o.seats[1].id}],guest,guests:[guest],isDirty:()=>false,onChange:()=>{}});
  });
  assert.ok(await page.locator("[data-approval-review]").isDisabled());
  await page.evaluate(()=>{window.__revision=2;window.__approval.refresh();});
  await page.locator("[data-approval-review]").click();
  await page.waitForFunction(()=>document.querySelector("[data-approval-status]").textContent.includes("blocking"));
  assert.ok(await page.locator("[data-approval-publish]").isDisabled());
  assert.match(await page.locator("[data-approval-results]").textContent(),/Confirmed seats missing/);
  await page.evaluate(()=>{window.__reviewBlocked=false;});
  await page.locator("[data-approval-review]").click();
  await page.waitForFunction(()=>!document.querySelector("[data-approval-publish]").disabled);
  page.once("dialog",d=>d.dismiss());await page.locator("[data-approval-publish]").click();
  assert.equal(await page.evaluate(()=>window.__publishCount),0);
  await page.evaluate(()=>{window.__stale=true;});
  page.once("dialog",d=>d.accept());await page.locator("[data-approval-publish]").click();
  await page.waitForFunction(()=>document.querySelector("[data-approval-status]").textContent.includes("Guest records changed"));
  assert.ok(await page.locator("[data-approval-publish]").isDisabled());
  await page.evaluate(()=>{window.__stale=false;});
  await page.locator("[data-approval-review]").click();
  await page.waitForFunction(()=>!document.querySelector("[data-approval-publish]").disabled);
  page.once("dialog",d=>d.accept());await page.locator("[data-approval-publish]").click();
  await page.waitForFunction(()=>document.querySelector("[data-approval-status]").textContent.includes("revision 2 saved"));
  assert.equal(await page.evaluate(()=>window.__publishCount),1);
  assert.match(await page.locator("[data-approved-locations]").textContent(),/Approved revision 1.*Seats 1/);
  assert.match(await page.locator("[data-locations]").textContent(),/Family · 2/);
  await page.close();
  console.log("PASS owner approval review, stale review and distinct approved guest seating");
 }
 // Supplier drawings and private coordinator exports use separate data.
 {
  const page=await browser.newPage({viewport:{width:390,height:844},acceptDownloads:true,reducedMotion:"reduce"});
  await page.route("**/*",route=>{
    const req=route.request(),uri=new URL(req.url());
    if(uri.origin!==new URL(url).origin)return route.abort();
    if(req.resourceType()==="script"&&!uri.pathname.startsWith("/assets/venue-"))return route.abort();
    return route.continue();
  });
  await page.goto(url);
  await page.evaluate(async()=>{
    document.body.dataset.activeView="planner";
    document.querySelectorAll(".view").forEach(el=>el.hidden=el.id!=="view-planner");
    document.querySelector("#view-planner").classList.add("planner-authenticated");
    document.querySelector("#planner-access-gate").hidden=true;
    document.querySelector("#planner-secure-shell").hidden=false;
    document.querySelector("#planner-secure-shell").removeAttribute("aria-hidden");
    const m=await import("/assets/venue-model.js?v=7"),editor=await import("/assets/venue-editor.js"),panel=await import("/assets/venue-export-panel.js");
    const plan=m.createPlan(),o=m.createObject("round",4,4,{label:"PRIVATE FAMILY",capacity:6});plan.floors[0].objects.push(o);
    plan.floors.push(m.createFloor("Upper floor",10,8));
    const assignments=[{guestId:"g1",seatId:o.seats[0].id}],guests=[{id:"g1",name:"PRIVATE GUEST",rsvp:"Yes",seats:1,contact:"SECRET CONTACT",code:"SECRET CODE"}];
    window.__venue=editor.mountVenueEditor(document.querySelector("#planner-workspace"),{initialPlan:plan,assignments,guests});
    window.__showApprovedExports=()=>panel.mountVenueExports(document.querySelector("#planner-workspace"),{getSource:()=>({revision:3,plan,assignments}),getGuests:()=>guests});
  });
  await page.locator('[data-action="export-panel"]').click();
  assert.equal(await page.locator('[data-venue-export="seating"]').isVisible(),false);
  async function download(kind){
   const pending=page.waitForEvent("download");await page.locator('[data-venue-export="'+kind+'"]').click();
   const d=await pending;return {name:d.suggestedFilename(),data:await readFile(await d.path())};
  }
  const svg=await download("svg");assert.match(svg.name,/working-draft-floor-1\.svg$/);assert.match(svg.data.toString(),/F1-01/);assert.doesNotMatch(svg.data.toString(),/PRIVATE|SECRET/);
  const png=await download("png");assert.equal(png.data.subarray(0,8).toString("hex"),"89504e470d0a1a0a");
  const csv=await download("inventory");assert.match(csv.data.toString(),/Table chair/);assert.doesNotMatch(csv.data.toString(),/PRIVATE|SECRET/);
  const popupPromise=page.waitForEvent("popup");
  await page.locator('[data-venue-export="print-all"]').click();
  const popup=await popupPromise;await popup.locator("#print").waitFor();
  assert.equal(await popup.locator("svg").count(),2);assert.equal(await popup.locator("table").count(),2);
  assert.doesNotMatch(await popup.locator("body").textContent(),/PRIVATE|SECRET/);await popup.close();
  assert.equal(await page.evaluate(()=>window.__venue.getAssignments().length),1);
  await page.evaluate(()=>window.__showApprovedExports());
  assert.match(await page.locator("[data-export-source]").textContent(),/Approved seating revision 3/);
  page.once("dialog",d=>d.accept());
  const privateCsv=await download("seating");assert.match(privateCsv.data.toString(),/PRIVATE GUEST/);assert.doesNotMatch(privateCsv.data.toString(),/SECRET CONTACT|SECRET CODE/);
  await page.close();
  console.log("PASS supplier SVG/PNG/print and private approved seating CSV exports");
 }
 // Approved wedding-day map: search across floors, attendance refresh,
 // split-party totals, and access to existing check-in records.
 for(const width of [1440,390]){
  const page=await browser.newPage({viewport:{width,height:900},reducedMotion:"reduce"});
  await page.route("**/*",route=>{
    const req=route.request(),uri=new URL(req.url());
    if(uri.origin!==new URL(url).origin)return route.abort();
    if(req.resourceType()==="script"&&!uri.pathname.startsWith("/assets/venue-"))return route.abort();
    return route.continue();
  });
  await page.goto(url);
  await page.evaluate(async()=>{
    document.body.dataset.activeView="planner";
    document.querySelectorAll(".view").forEach(el=>el.hidden=el.id!=="view-planner");
    document.querySelector("#view-planner").classList.add("planner-authenticated");
    document.querySelector("#planner-access-gate").hidden=true;
    document.querySelector("#planner-secure-shell").hidden=false;
    document.querySelector("#planner-secure-shell").removeAttribute("aria-hidden");
    const m=await import("/assets/venue-model.js?v=7"),mod=await import("/assets/venue-attendance.js");
    const plan=m.createPlan(),ground=plan.floors[0],upper=m.createFloor("Upper floor",12,8);
    const a=m.createObject("round",4,4,{label:"Family",capacity:6}),b=m.createObject("rectangle",4,4,{label:"Friends",capacity:4}),c=m.createObject("round",10,5,{label:"Single table",capacity:4});
    ground.objects.push(a,c);upper.objects.push(b);plan.floors.push(upper);
    const assignments=[{guestId:"g1",seatId:a.seats[0].id},{guestId:"g1",seatId:b.seats[0].id},{guestId:"g2",seatId:c.seats[0].id},{guestId:"g2",seatId:c.seats[1].id}];
    const guests=[{id:"g1",name:"Example split family",seats:2,rsvp:"Yes",confirmed:2,checkedIn:1},{id:"g2",name:"Example friends",seats:2,rsvp:"Yes",confirmed:2,checkedIn:0}];
    const snapshot={revision:3,plan,assignments};
    window.__mapOriginal=JSON.stringify(snapshot);window.__mapSnapshot=snapshot;window.__mapFloor=upper.id;window.__mapRefreshFail=false;window.__openedGuest="";
    window.__map=mod.mountAttendanceMap(document.querySelector("#planner-workspace"),{snapshot,guests,openGuest:async id=>{window.__openedGuest=id;},refresh:async()=>{if(window.__mapRefreshFail)throw Error("Network unavailable");return {snapshot,guests:guests.map(g=>({...g,checkedIn:g.id==="g2"?2:g.checkedIn}))};}});
  });
  assert.match(await page.locator("[data-map-totals]").textContent(),/1 \/ 4 checked in/);
  assert.equal(await page.locator('[data-attendance-state="party-level"]').count(),1);
  assert.equal(await page.locator('[data-attendance-state="expected"]').count(),1);
  await page.locator("[data-map-search]").fill("split family");
  const targetFloor=await page.evaluate(()=>window.__mapFloor);
  const location=page.getByRole("button",{name:"Show Upper floor / Friends",exact:true});
  assert.equal(await location.count(),1,await page.locator("[data-map-results]").textContent());
  await location.click();
  assert.equal(await page.locator("[data-map-floor]").inputValue(),targetFloor);
  assert.match(await page.locator("[data-map-details]").textContent(),/Party seated at multiple locations/);
  await page.locator("[data-map-details]").getByRole("button",{name:"Open check-in record"}).click();
  await page.waitForFunction(()=>window.__openedGuest==="g1");
  await page.locator("[data-map-refresh]").click();
  await page.waitForFunction(()=>document.querySelector("[data-map-status]").textContent.includes("Server data refreshed"));
  assert.match(await page.locator("[data-map-totals]").textContent(),/3 \/ 4 checked in/);
  await page.locator("[data-map-floor]").selectOption({index:0});
  assert.equal(await page.locator('[data-attendance-state="arrived"]').count(),1);
  assert.equal(await page.locator('[data-map-seat][data-assigned="true"]').count(),3);
  await page.evaluate(()=>{window.__mapRefreshFail=true;});
  await page.locator("[data-map-refresh]").click();
  await page.waitForFunction(()=>document.querySelector("[data-map-status]").textContent.includes("last loaded snapshot"));
  assert.match(await page.locator("[data-map-totals]").textContent(),/3 \/ 4 checked in/);
  assert.equal(await page.evaluate(()=>JSON.stringify(window.__mapSnapshot)),await page.evaluate(()=>window.__mapOriginal));
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
  await page.close();
  console.log("PASS approved attendance map, split parties and safe refresh",width);
 }
 // Beginner-friendly tool groups, library search and canvas focus.
 for(const width of [1440,390]){
  const page=await browser.newPage({viewport:{width,height:900},reducedMotion:"reduce"});
  await page.route("**/*",route=>{
    const req=route.request(),uri=new URL(req.url());
    if(uri.origin!==new URL(url).origin)return route.abort();
    if(req.resourceType()==="script"&&!uri.pathname.startsWith("/assets/venue-"))return route.abort();
    return route.continue();
  });
  await page.goto(url);
  await page.evaluate(async()=>{
    document.body.dataset.activeView="planner";
    document.querySelectorAll(".view").forEach(el=>el.hidden=el.id!=="view-planner");
    document.querySelector("#view-planner").classList.add("planner-authenticated");
    document.querySelector("#planner-access-gate").hidden=true;
    document.querySelector("#planner-secure-shell").hidden=false;
    document.querySelector("#planner-secure-shell").removeAttribute("aria-hidden");
    const mod=await import("/assets/venue-editor.js");
    window.__venue=mod.mountVenueEditor(document.querySelector("#planner-workspace"));
  });
  assert.equal(await page.locator(".venue-tool-group").count(),5);
  await page.locator("[data-library-search]").fill("banquet");
  assert.equal(await page.locator("[data-add]:visible").count(),1);
  assert.equal(await page.locator('[data-add="banquet"] svg').count(),1);
  await page.locator('[data-add="banquet"]').click();
  assert.equal(await page.evaluate(()=>window.__venue.getPlan().floors[0].objects.length),1);
  await page.locator('[data-action="toggle-library"]').click();
  assert.equal(await page.locator(".venue-library").isVisible(),false);
  await page.locator('[data-action="toggle-properties"]').click();
  assert.equal(await page.locator(".venue-properties").isVisible(),false);
  await page.locator('[data-action="focus-workspace"]').click();
  assert.equal(await page.locator(".venue-focus").count(),1);
  await page.locator('[data-action="focus-workspace"]').press("Escape");
  assert.equal(await page.locator(".venue-focus").count(),0);
  await page.locator('[data-action="toggle-library"]').click();
  await page.locator('[data-action="toggle-properties"]').click();
  assert.equal(await page.locator(".venue-library").isVisible(),true);
  assert.equal(await page.locator(".venue-properties").isVisible(),true);
  await page.locator('[data-action="undo"]').press("Control+z");
  assert.equal(await page.evaluate(()=>window.__venue.getPlan().floors[0].objects.length),0);
  await page.locator('[data-action="redo"]').press("Control+Shift+z");
  assert.equal(await page.evaluate(()=>window.__venue.getPlan().floors[0].objects.length),1);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
  await page.close();
  console.log("PASS grouped tools, visual object search and focus workspace",width);
 }
 // Large but realistic reception fixture: 60 tables, 600 chairs, 300 assignments.
 {
  const page=await browser.newPage({viewport:{width:1440,height:900},reducedMotion:"reduce"});
  await page.route("**/*",route=>{
    const req=route.request(),uri=new URL(req.url());
    if(uri.origin!==new URL(url).origin)return route.abort();
    if(req.resourceType()==="script"&&!uri.pathname.startsWith("/assets/venue-"))return route.abort();
    return route.continue();
  });
  await page.goto(url);
  const timing=await page.evaluate(async()=>{
    document.body.dataset.activeView="planner";
    document.querySelectorAll(".view").forEach(el=>el.hidden=el.id!=="view-planner");
    document.querySelector("#view-planner").classList.add("planner-authenticated");
    document.querySelector("#planner-access-gate").hidden=true;
    document.querySelector("#planner-secure-shell").hidden=false;
    document.querySelector("#planner-secure-shell").removeAttribute("aria-hidden");
    const m=await import("/assets/venue-model.js?v=7"),editor=await import("/assets/venue-editor.js");
    const plan=m.createPlan(),f=plan.floors[0];f.width=40;f.height=30;
    const assignments=[],guests=[];
    for(let i=0;i<60;i++){
     const o=m.createObject("round",2+i%10*4,2+Math.floor(i/10)*4,{w:1.8,capacity:10,label:"T"+(i+1)});
     f.objects.push(o);guests.push({id:"g"+i,name:"Synthetic party "+i,seats:5,confirmed:5,rsvp:"Yes"});
     assignments.push(...o.seats.slice(0,5).map(s=>({guestId:"g"+i,seatId:s.id})));
    }
    window.__largeOriginal=JSON.stringify(assignments);
    const start=performance.now();
    window.__venue=editor.mountVenueEditor(document.querySelector("#planner-workspace"),{initialPlan:plan,assignments,guests});
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    return {ms:Math.round(performance.now()-start),geometryBytes:new TextEncoder().encode(JSON.stringify(plan)).length,assignmentBytes:new TextEncoder().encode(JSON.stringify(assignments)).length};
  });
  assert.ok(timing.ms<10000,"Large fixture render exceeded 10 second smoke-test ceiling: "+timing.ms);
  assert.ok(timing.geometryBytes<350000&&timing.assignmentBytes<100000);
  assert.equal(await page.locator("[data-canvas] [data-object]").count(),60);
  assert.equal(await page.locator("[data-canvas] [data-seat]").count(),600);
  await page.locator('[data-action="warnings"]').click();
  await page.locator('[data-action="seating"]').click();
  assert.equal(await page.evaluate(()=>window.__venue.getAssignments().length),300);
  await page.locator('[data-action="seating"]').click();
  await page.locator('[data-canvas] [data-object]').first().dispatchEvent("keydown",{key:"Enter"});
  await page.locator('[data-action="rotate-quarter"]').click();
  await page.locator('[data-action="undo"]').click();
  assert.deepEqual(await page.evaluate(()=>window.__venue.getAssignments()),JSON.parse(await page.evaluate(()=>window.__largeOriginal)));
  console.log("PASS large reception smoke test",JSON.stringify(timing));
  await page.close();
 }
 // Exercise actual media rendering and editor against synthetic local records.
 const mediaCode=(await readFile(resolve(root,"assets/wedding-media.js"),"utf8")).replace(/^import .*$/gm,"").replace(/^export\s+(?=(async\s+)?function|const|let)/gm,"");
 for(const width of [390,1024]){
  const page=await browser.newPage({viewport:{width,height:760}});
  await page.route("**/*",route=>route.request().resourceType()==="script"||!route.request().url().startsWith("http://127.0.0.1:")?route.abort():route.continue());
  await page.goto(url.replace("index.html","guest-details.html"));
  const result=await page.evaluate(async code=>{
   const records={attire1:{src:"assets/photos/our-story-formal.webp",caption:"Attire example",colors:""},palette:{src:"",caption:"Example palette",colors:"#AABBCC,#DDEEFF"},invitationCover:{src:"assets/photos/our-story-formal.webp",caption:"Shared image",colors:""}};
   const writes=[];
   const doc=(_,collection,slot)=>slot;
   const onSnapshot=(slot,cb)=>{cb({exists:()=>Boolean(records[slot]),data:()=>records[slot]});return()=>{}};
   const getDoc=async slot=>({data:()=>records[slot]});
   const setDoc=async(slot,value)=>{writes.push({slot,value});records[slot]=value;};
   const media=new Function("enableAppCheck","getWeddingClient","getFirestore","doc","onSnapshot","getDoc","setDoc","serverTimestamp",code+"\nreturn {startMedia,mountMediaEditor,compressImage,GUIDE_SLOTS,ALL_MEDIA_SLOTS};")(()=>{},()=>({app:{}}),()=>({}),doc,onSnapshot,getDoc,setDoc,()=>0);
   media.startMedia(media.GUIDE_SLOTS);
   const canvas=document.createElement("canvas");canvas.width=800;canvas.height=600;canvas.getContext("2d").fillRect(0,0,800,600);
   const blob=await new Promise(resolve=>canvas.toBlob(resolve,"image/png"));
   const compressed=await media.compressImage(new File([blob],"reference.png",{type:"image/png"}));
   const editor=document.createElement("section");editor.className="wedding-media-editor";document.body.appendChild(editor);
   await media.mountMediaEditor(editor,media.ALL_MEDIA_SLOTS);
   const cardCount=editor.querySelectorAll("[data-editor-slot]").length;
   const reuse=editor.querySelector('[data-editor-slot="invitationCover"] .media-card-reuse').textContent;
   editor.querySelector('[data-editor-slot="palette"]').click();
   await Promise.resolve();
   const picker=editor.querySelector('input[type="color"]');picker.value="#123456";
   [...editor.querySelectorAll("button")].find(x=>x.textContent==="Add color").click();
   [...editor.querySelectorAll("button")].find(x=>x.textContent==="Publish visual").click();
   await Promise.resolve();await Promise.resolve();
   return {cardCount,reuse,visual:!document.getElementById("guest-visual-guide").hidden,attire:!document.querySelector('[data-media-slot="attire1"]').closest("figure").hidden,emptyAttire:document.querySelector('[data-media-slot="attire2"]').closest("figure").hidden,swatches:document.querySelector('[data-media-slot="palette"]').children.length,caption:document.querySelector('[data-media-caption="attire1"]').textContent,compressed:compressed.startsWith("data:image/jpeg;base64,")&&compressed.length<=180000,write:writes[0],overflow:document.documentElement.scrollWidth>innerWidth+1};
  },mediaCode);
  assert.ok(result.visual&&result.attire&&result.emptyAttire&&result.compressed);
  assert.equal(result.cardCount,13);
  assert.match(result.reuse,/Our story · second photograph/);
  assert.equal(result.caption,"Attire example");
  assert.equal(result.swatches,3);
  assert.equal(result.write.slot,"palette");
  assert.equal(result.write.value.colors,"#AABBCC,#DDEEFF,#123456");
  assert.equal(result.overflow,false,"Guest guide exceeds viewport width");
  console.log("PASS visual guide",width);
  await page.close();
 }
 // Exercise the real handoff module with synthetic guest identity only.
 const guestCode=(await readFile(resolve(root,"assets/guest-camera.js"),"utf8"))
  .replace(/^import .*$/gm,"")
  .replace(/initializeGuestCameraAccess\(\);\s*$/,"");
 const fakeCode="ABCDEFGH"; // synthetic test only, never a real invitation
 for(const fixture of [
  {name:"Messenger Android",ua:"Mozilla/5.0 (Linux; Android 15) [FBAN/Messenger;FBAV/500.0]",blocked:true},
  {name:"Messenger iOS",ua:"Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) [FBAN/MessengerForiOS;FBAV/500.0]",blocked:true},
  {name:"Chrome Android",ua:"Mozilla/5.0 (Linux; Android 15) Chrome/135.0.0.0 Mobile Safari/537.36",blocked:false},
  {name:"Safari iOS",ua:"Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Version/18.0 Mobile/15E148 Safari/604.1",blocked:false}
 ]){
  const context=await browser.newContext({viewport:{width:390,height:700},userAgent:fixture.ua});
  const page=await context.newPage();
  await page.route("**/*",route=>route.request().resourceType()==="script"||!route.request().url().startsWith("http://127.0.0.1:")?route.abort():route.continue());
  await page.goto(url+"?camera=1#camera/"+fakeCode);
  const initial=await page.evaluate(({code,fakeCode})=>{
   document.querySelectorAll(".view").forEach(el=>el.hidden=el.id!=="view-camera");
   const guest=new Function("guestAccessConfig","getGuestClient","callGuestFunction",code+"\nauthApi={setPersistence:async()=>{},browserLocalPersistence:{}};return {absorbInvitationUrl,verifyCode,enterCameraMode,restoreOnThisDevice,browserHandoffRequired};");
   window.__guest=guest({enabled:false,driveUploadsEnabled:false},()=>({auth:{authStateReady:async()=>{},currentUser:{uid:"test",isAnonymous:true}}}),()=>async()=>({data:{partyLabel:"Sample Guest Family",invitedSeats:3,rsvp:"Yes",confirmedSeats:2}}));
   window.__guest.absorbInvitationUrl();
   return {blocked:window.__guest.browserHandoffRequired,hash:location.hash,open:document.querySelector("#camera-browser-dialog").open};
  },{code:guestCode,fakeCode});
  assert.equal(initial.blocked,fixture.blocked,fixture.name);
  assert.equal(initial.open,fixture.blocked);
  assert.equal(initial.hash,fixture.blocked?"#camera/"+fakeCode:"#camera");
  await page.waitForFunction(()=>document.querySelector("#guest-welcome-rsvp").textContent==="RSVP: 2 attending");
  assert.equal(await page.locator("#guest-invitation-recipient").textContent(),"For Sample Guest Family");
  assert.equal(await page.locator("#guest-invitation-seat-summary").textContent(),"3 reserved seats");
  const guide=page.locator("#guest-invitation-details-link");
  assert.equal(await guide.getAttribute("href"),"./guest-details.html#"+fakeCode);
  assert.ok(await guide.isVisible());assert.ok((await guide.boundingBox()).height>=44);
  const cameraAction=page.locator("#guest-invitation-continue");
  assert.ok(await cameraAction.isEnabled());
  assert.ok((await guide.boundingBox()).y<(await cameraAction.boundingBox()).y);
  assert.equal(await page.locator(".guest-invite-pass").getAttribute("open"),null);
  if(fixture.blocked){
   const dialog=page.locator("#camera-browser-dialog");
   assert.ok(await dialog.isVisible());
   const bounds=await dialog.boundingBox();assert.ok(bounds.width<=390 && bounds.height<=700);
   assert.match(await dialog.textContent(),/Tap the three dots/);
   assert.match(await dialog.textContent(),/Choose “Open in browser”/);
   assert.equal(await dialog.locator("button").count(),2);
   assert.equal(new URL(page.url()).hash,"#camera/"+fakeCode);
   await page.evaluate(()=>Object.defineProperty(navigator,"clipboard",{configurable:true,value:{writeText:async()=>{throw Error("blocked")}}}));
   await page.locator("#camera-browser-copy").click();
   assert.equal(await page.locator("#camera-browser-link").inputValue(),url+"?camera=1#camera/"+fakeCode);
   await page.evaluate(()=>{window.__copied="";Object.defineProperty(navigator,"clipboard",{configurable:true,value:{writeText:async text=>{window.__copied=text;}}});});
   await page.locator("#camera-browser-copy").click();
   assert.equal(await page.evaluate(()=>window.__copied),url+"?camera=1#camera/"+fakeCode);
   assert.match(await page.locator("#camera-browser-status").textContent(),/Link copied/);
   await page.locator("#camera-browser-close").click();
   assert.equal(await dialog.isVisible(),false);
   assert.ok(await page.locator("#guest-invitation-landing").isVisible());
   const result=await page.evaluate(async code=>window.__guest.verifyCode(code),fakeCode);
   assert.equal(result,false);assert.ok(await dialog.isVisible());
   await page.locator("#camera-browser-close").click();
   await page.evaluate(()=>window.__guest.enterCameraMode({cameraOpen:true}));
   assert.equal(await page.locator("#camera-session").isVisible(),false);
  }
  if(!fixture.blocked){
    for(const width of [320,390,768,1440]){
      await page.setViewportSize({width,height:720});
      const layout=await page.evaluate(()=>{
        const card=document.querySelector(".guest-welcome-card").getBoundingClientRect();
        return {overflow:document.documentElement.scrollWidth>innerWidth+1,
          cardFits:card.left>=-1&&card.right<=innerWidth+1};
      });
      assert.ok(layout.cardFits&&!layout.overflow,"Invitation landing overflows "+width+"px");
    }
  }
  console.log("PASS browser handoff and personalized landing",fixture.name);
  await context.close();
 }
}finally{if(browser)await browser.close();await new Promise(r=>server.close(r));}
