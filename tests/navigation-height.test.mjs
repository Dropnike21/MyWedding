import {readFileSync} from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
const css=read("assets/navigation-layout.css"),html=read("index.html"),app=read("assets/app.js"),planner=read("assets/planner.js");
test("height-based navigation styles load after the responsive theme",()=>{
 const nav=html.indexOf("assets/navigation-layout.css");
 assert.ok(nav>html.indexOf("assets/mobile-layout.css"));
 assert.match(css,/\.site-header,\.page-scrolled \.site-header\{height:80px;min-height:80px\}/);
 assert.match(css,/max-height:720px/);
 assert.match(css,/\.site-header,\.page-scrolled \.site-header\{height:64px;min-height:64px\}/);
});
test("planner rail sticks below the measured header and has independent overflow",()=>{
 assert.match(css,/\.planner-authenticated \.planner-app\{overflow:clip\}/);
 assert.match(css,/position:sticky;top:calc\(var\(--site-nav-height\) \+ var\(--planner-nav-gap\)\)/);
 assert.match(css,/max-height:calc\(100dvh - var\(--site-nav-height\)/);
 assert.match(css,/overflow-y:auto/);
 assert.match(app,/ResizeObserver\(measure\)\.observe\(header\)/);
 assert.match(app,/setProperty\("--site-nav-height",height\+"px"\)/);
});
test("short mobile screens keep the workspace accessible",()=>{
 assert.match(css,/max-height:600px/);
 assert.match(css,/max-height:380px/);
 assert.match(css,/\.planner-mobile-section-picker\{position:relative;top:auto\}/);
 assert.match(planner,/previousView!==view/);
 assert.match(planner,/sidebar\.scrollTop/);
});
