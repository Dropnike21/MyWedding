import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";
import test from "node:test";
import assert from "node:assert/strict";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
test("real pending data and first snapshot drive nonblocking feedback",()=>{
 const els=new Map(["wedding-big-day","countdown","wedding-venue-fact"].map(id=>[id,{dataset:{},animate(){throw Error("reduced motion must not animate")}}]));
 const window={};const timers=new Map();let seq=0;
 runInNewContext(read("assets/wedding-entrance.js"),{window,document:{getElementById:id=>els.get(id),body:{classList:{contains:()=>false}}},matchMedia:()=>({matches:true}),setTimeout:fn=>{timers.set(++seq,fn);return seq},clearTimeout:id=>timers.delete(id)});
 window.WeddingEntrance.beginPublic();assert.equal(els.get("countdown").dataset.weddingLoading,"true");
 window.WeddingEntrance.beginPublic();assert.equal(timers.size,1);
 window.WeddingEntrance.finishPublic();assert.equal(els.get("countdown").dataset.weddingLoading,undefined);assert.equal(timers.size,0);
 const pub=read("assets/public-wedding.js");assert.match(pub,/snapshot=>\{\s*window\.WeddingEntrance\?\.finishPublic\(\)/);
 assert.match(read("assets/guest-details.js"),/\.finally\(\(\)=>window\.WeddingEntrance\?\.finishInvitation\(\)\)/);
 assert.match(read("assets/app.js"),/WeddingEntrance\?\.enter\(activeSection\)/);
 assert.match(read("assets/planner.js"),/WeddingEntrance\?\.enter\(root\)/);
});
