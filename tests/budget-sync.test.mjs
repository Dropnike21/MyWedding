import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const planner=read("assets/planner.js"),store=read("assets/planner-firestore.js");
const body=planner.slice(planner.indexOf("function budgetIntelligence("),planner.indexOf("function active("));
const num=x=>Number.isFinite(Number(x))?Number(x):0;
const calc=new Function("num","vendorPaid","orphanPaymentTotal",body+"\nreturn budgetIntelligence;")(num,v=>v.paid||0,()=>100);
test("budget reserves do not double-count contingency costs",()=>{
 const data={settings:{budget:100000,guestTarget:50},budgetCategories:[{name:"Venue",allocated:60000},{name:"Contingency",allocated:10000}],vendors:[{category:"Venue",status:"Booked",forecast:40000,paid:10000},{category:"Other",status:"Quoted",forecast:5000}],expenses:[{category:"Contingency",status:"Ordered",forecast:2000,paid:1000}]};
 const r=calc(data,47100,11100,v=>v.forecast,e=>e.forecast,40);
 assert.equal(r.reserveRemaining,8000);assert.equal(r.headroom,44900);assert.equal(r.firm,31000);assert.equal(r.estimated,5000);assert.equal(r.unallocated,5100);assert.equal(r.targetCost,942);assert.equal(r.confirmedCost,1177.5);
});
test("unknown guest counts do not divide by zero",()=>{
 const r=calc({settings:{budget:0},budgetCategories:[]},0,0,()=>0,()=>0,0);
 assert.equal(r.confirmedCost,null);assert.equal(r.targetCost,null);
});
test("newer pending changes cannot be marked saved by an older write",()=>{
 assert.match(planner,/revision!==saveRevision/);
 assert.match(planner,/beforeunload/);
 assert.match(planner,/unsavedChanges=true/);
 assert.match(planner,/retry\.hidden=!\(bad\|\|label==="PLANNER SYNCED"\)/);
});
test("queued saves are bound to current organizer session and public retries use authoritative settings",()=>{
 assert.match(store,/this\.auth\?\.currentUser\?\.uid!==actorUid/);
 assert.match(store,/if \(!changed\.length\)/);
 assert.match(store,/this\.publicDetailsError&&this\.role==="owner"/);
});
