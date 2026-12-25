import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
const planner=read("assets/planner.js");
const code=planner.slice(planner.indexOf("function paymentTotal(status)"),planner.indexOf("function ensureBudgetCategory"));
const calc=new Function("db","active","num",code+"\nreturn {forecast:totalCommitted(),paid:totalPaid(),category:categoryForecast('Venue'),upcoming:upcomingFinance()};");
const active=rows=>(rows||[]).filter(x=>!x.archived);
const num=x=>Number.isFinite(Number(x))?Number(x):0;
test("budget forecast counts supplier schedules once and preserves paid cancelled costs",()=>{
 const db={vendors:[{id:"a",category:"Venue",quote:10000,agreed:8000,status:"Booked"},{id:"b",category:"Venue",quote:20000,status:"Cancelled"},{id:"c",category:"Photo",quote:4000,status:"Quoted"}],payments:[{vendorId:"a",amount:3000,status:"Paid"},{vendorId:"a",amount:5000,status:"Due",dueDate:"2027-01-01",description:"Balance"},{vendorId:"b",amount:1000,status:"Paid"}],expenses:[{category:"Rings",expectedCost:3000,paid:1000,status:"Ordered",dueDate:"2027-01-02",name:"Rings"},{category:"Rings",expectedCost:9000,paid:500,status:"Cancelled"}]};
 const actual=calc(db,active,num);
 assert.equal(actual.forecast,16500);
 assert.equal(actual.paid,5500);
 assert.equal(actual.category,9000);
 assert.equal(actual.upcoming.length,2);
 assert.equal(actual.upcoming[1].amount,2000);
});
test("empty finance state produces zeroes",()=>assert.deepEqual(calc({vendors:[],payments:[],expenses:[]},active,num),{forecast:0,paid:0,category:0,upcoming:[]}));
test("RSVP mode is enforced in backend and controls require verified invitation",()=>{
 const backend=read("functions/index.js").split("exports.respondToInvitation =")[1];
 const guest=read("assets/guest-details.js");
 assert.match(backend,/tx\.get\(db\.doc\("publicWeddingDetails\/current"\)\)/);
 assert.match(backend,/details\.get\("rsvpMode"\)==="Messenger only"/);
 assert.match(guest,/form\.hidden=!invitation\|\|mode==="Messenger only"/);
});

test("archiving a direct expense preserves amounts already paid but removes future costs",()=>{
 const out=calc({vendors:[],payments:[],expenses:[{expectedCost:1000,paid:350,archived:true}]},active,num);
 assert.equal(out.forecast,350);
 assert.equal(out.paid,350);
});
test("supplier balances identify unscheduled obligations",()=>{
 const out=calc({vendors:[{id:"v",category:"Venue",agreed:12000,status:"Booked"}],payments:[{vendorId:"v",amount:2000,status:"Paid"},{vendorId:"v",amount:3000,status:"Due",dueDate:"2027-01-10",description:"Deposit"}],expenses:[]},active,num);
 assert.equal(out.forecast,12000);
 assert.equal(out.paid,2000);
 assert.equal(out.forecast-out.paid-out.upcoming[0].amount,7000);
});
test("unrelated planner changes cannot overwrite newer RSVP fields",()=>{
 const source=read("assets/planner-firestore.js");
 const helpers=source.slice(source.indexOf("function sanitize"),source.indexOf("function collectionMap"));
 const patch=source.match(/const patch=prior\s*\?[^;]+;/)[0];
 const changed=new Function("prior","record",helpers+"\n"+patch+"\nreturn patch;");
 const before={id:"g1",table:"A",rsvp:"Pending",confirmed:0};
 assert.deepEqual(changed(before,{...before,table:"B"}),{table:"B"});
});
test("latest planner seat allotment is used for invitation display and RSVP limit",()=>{
 const backend=read("functions/index.js");
 assert.match(backend,/currentSeats=Number\(guest\.get\("seats"\)\)/);
 assert.match(backend,/currentSeats=Number\(planningGuest\.get\("seats"\)\)/);
 assert.ok(backend.indexOf("maxSeats=currentSeats")<backend.indexOf("attending > maxSeats"));
});
test("all curated wedding photo assets are present and the social preview is generic",()=>{
 const html=read("index.html"),details=read("guest-details.html");
 const refs=[...html.matchAll(/assets\/photos\/([a-z.-]+)/g),...details.matchAll(/assets\/photos\/([a-z.-]+)/g)];
 assert.ok(refs.length>=11);
 for(const ref of refs){
  const bytes=readFileSync(new URL("../assets/photos/"+ref[1],import.meta.url));
  assert.ok(bytes.length>1000);
  assert.ok(bytes.length<250000);
 }
 assert.match(html,/og:image.*invitation-landscape\.jpg/);
 assert.match(details,/name="robots" content="noindex, nofollow"/);
 assert.match(html,/loading="lazy" decoding="async"/);
});
