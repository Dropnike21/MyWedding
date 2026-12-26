import {readFileSync} from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const html=read("guest-details.html"),js=read("assets/guest-details.js"),app=read("assets/app.js"),planner=read("assets/planner.js");
test("fixed booklet has eight pages, real RSVP, and controls outside the pages",()=>{
 assert.equal((html.match(/ data-book-page /g)||[]).length,8);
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
