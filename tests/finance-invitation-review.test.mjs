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
