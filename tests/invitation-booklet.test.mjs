import {readFileSync} from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const html=read("guest-details.html"),js=read("assets/guest-details.js"),app=read("assets/app.js"),planner=read("assets/planner.js");
test("fixed booklet has ten pages, real RSVP, and controls outside the pages",()=>{
 assert.equal((html.match(/ data-book-page /g)||[]).length,10);
 assert.match(html,/id="guest-details-rsvp-form"/);
 assert.match(html,/id="booklet-prev"/);assert.match(html,/id="booklet-side-next"/);
 assert.match(html,/id="booklet-page-number"/);
 assert.match(js,/startMedia\(\[\.\.\.new Set\(slots\)\]\)/);
 assert.match(js,/leaf\.inert=true/);assert.match(js,/reduceMotion\.matches/);
});
test("legacy links redirect and new links point to the booklet, with an explicit camera route",()=>{
 assert.match(app,/searchParams\.get\("camera"\)!=="1"/);
 assert.match(app,/location\.replace\(new URL\("\.\/guest-details\.html#"/);
 assert.match(planner,/new URL\("\.\/guest-details\.html#"/);
 assert.match(js,/\.\/index\.html\?camera=1#camera\//);
 assert.doesNotMatch(js,/weddings\/main|private.*timeline/);
});

test("refined leaf animation has two inert faces and no duplicate media bindings",()=>{
 assert.match(js,/booklet-turn-front/);assert.match(js,/booklet-turn-back/);
 assert.match(js,/leaf\.inert=true/);
 assert.match(js,/"data-media-slot","data-media-caption","data-book-src"/);
 assert.match(js,/rect\.height>1600/);
 assert.match(js,/reduceMotion\.addEventListener/);
 assert.match(js,/setAttribute\("aria-current","page"\)/);
 assert.match(html,/booklet-page-caption/);
 assert.match(read("assets/guest-details.css"),/booklet-botanical\.svg/);
 assert.match(read("assets/guest-details.css"),/booklet-turn-back\{[^}]*rotateY\(180deg\)/);
});

test("viewport fitting preserves readable scrollable content and compact controls",()=>{
 const css=read("assets/guest-details.css");
 assert.equal((html.match(/class="booklet-page-content"/g)||[]).length,10);
 assert.match(css,/height:100dvh;margin:0 auto/);
 assert.match(css,/\.booklet-page-content\{[\s\S]*?overflow:auto;overscroll-behavior:contain/);
 assert.match(css,/top:50%;transform:translateY\(-50%\)/);
 assert.match(css,/\.booklet-side-prev\{left:calc\(var\(--book-gutter\) - 22px\)\}/);
 assert.match(css,/\.booklet-rsvp \.guest-rsvp-options\{grid-template-columns:repeat\(3,minmax\(0,1fr\)\)/);
 assert.match(js,/copiedContent\.scrollTop=originalContent\.scrollTop/);
});

test("overflow cues are local to each visible page and do not change page height",()=>{
 assert.equal((html.match(/class="booklet-scroll-hint"/g)||[]).length,10);
 assert.match(js,/content\.scrollHeight-content\.clientHeight-content\.scrollTop>3/);
 assert.match(js,/hint\.hidden=!overflow\|\|!remaining/);
 assert.match(js,/new MutationObserver\(scheduleOverflowCheck\)/);
 assert.match(js,/new ResizeObserver\(scheduleOverflowCheck\)/);
 assert.match(read("assets/guest-details.css"),/\.booklet-scroll-hint\{position:absolute/);
});

test("return navigation is tab scoped and camera exits protect outstanding photos",()=>{
 const helper=read("assets/invitation-return.js"),camera=read("assets/guest-camera.js"),controls=read("assets/camera-controls.js");
 assert.match(helper,/sessionStorage\.setItem/);
 assert.doesNotMatch(helper,/localStorage\.setItem/);
 assert.match(helper,/url\.hash=code/);
 assert.match(helper,/cancelable:true/);
 assert.match(js,/WeddingInvitationReturn\?\.remember\(code\)/);
 assert.match(camera,/WeddingInvitationReturn\?\.remember\(code\)/);
 assert.match(camera,/if\(!queuedPhotoCount&&!verificationInProgress\)return/);
 assert.match(controls,/if\(!camera\.capturing\)return/);
 assert.match(read("index.html"),/id="camera-invitation-return"/);
 assert.match(html,/id="booklet-code-entry"/);
});

test("storybook has public photo memories and accessible alternate viewing",()=>{
 assert.match(html,/id="book-story"/);assert.match(html,/id="book-gallery"/);
 assert.match(html,/id="booklet-reading-mode"/);
 assert.match(js,/if\(!bookReady\|\|!img.currentSrc/);
 assert.match(js,/photoDialog.showModal\(\)/);
 assert.match(js,/readingMode=!readingMode/);
 assert.match(js,/cornerDrag/);
 assert.match(read("assets/guest-details.css"),/\.storybook-reading/);
 assert.match(read("assets/wedding-media.js"),/label.textContent=paletteNames\[color\]\|\|color/);
});
