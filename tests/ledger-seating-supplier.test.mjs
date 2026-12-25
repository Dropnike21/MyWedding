import {readFileSync} from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
const planner=read("assets/planner.js");
const active=rows=>(rows||[]).filter(r=>!r.archived);
const num=x=>Number.isFinite(Number(x))?Number(x):0;
const helpers=planner.slice(planner.indexOf("function supplierComparison"),planner.indexOf("function ensureBudgetCategory"));
const {supplierComparison,contributionTotals,seatingSummary}=new Function("active","num",helpers+"\nreturn {supplierComparison,contributionTotals,seatingSummary};")(active,num);
test("actual contributions separate funds, contributor and withdrawal direction",()=>{
 const t=contributionTotals([{fund:"Civil",contributor:"Angela",direction:"Deposit",amount:5000},{fund:"Civil",contributor:"Joseph",direction:"Deposit",amount:6000},{fund:"Civil",contributor:"Angela",direction:"Withdrawal",amount:1000},{fund:"Garden",contributor:"Other",direction:"Deposit",amount:3000},{fund:"Civil",contributor:"Joseph",direction:"Deposit",amount:10000,archived:true}]);
 assert.deepEqual(t.Civil,{Angela:4000,Joseph:6000,Other:0,net:10000});
 assert.deepEqual(t.Garden,{Angela:0,Joseph:0,Other:3000,net:3000});
});
test("seating distinguishes reserved, confirmed and checked-in seats, unknown tables and capacity",()=>{
 const s=seatingSummary([{table:" table A ",seats:5,rsvp:"Yes",confirmed:4,checkedIn:3,dietary:"Allergy"},{table:"Table A",seats:4,rsvp:"Pending"},{table:"Table A",seats:2,rsvp:"No"},{table:"Missing",seats:2,rsvp:"Yes",confirmed:2},{table:"",seats:1,rsvp:"Yes",confirmed:1,checkedIn:2}],[{id:"a",name:"Table A",capacity:8}]);
 assert.equal(s.confirmed,7);assert.equal(s.unassigned,3);assert.equal(s.unknownTable,2);
 assert.equal(s.groups[0].reserved,9);assert.equal(s.groups[0].confirmed,4);
 assert.equal(s.checkedIn,5);assert.equal(s.checkInMismatch,1);assert.equal(s.dietary,1);
 assert.equal(s.capacity,8);
});
test("alternative supplier costs are excluded while paid amounts remain",()=>{
 const body=planner.slice(planner.indexOf("function paymentTotal(status)"),planner.indexOf("function ensureBudgetCategory"));
 const db={vendors:[{id:"a",category:"Venue",quote:10000,forecastTreatment:"Comparison only",status:"Quoted"},{id:"b",category:"Venue",quote:15000,status:"Considering"}],expenses:[],payments:[{vendorId:"a",amount:500,status:"Paid"}]};
 const totals=new Function("db","active","num",body+"\nreturn {forecast:totalCommitted(),paid:totalPaid()};")(db,active,num);
 assert.deepEqual(totals,{forecast:15500,paid:500});
 assert.deepEqual(supplierComparison(db.vendors)[0].options.map(v=>v.id),["a","b"]);
});
test("new Firestore collections have role-based permissions and never appear in public projection",()=>{
 const rules=read("firestore.rules"),store=read("assets/planner-firestore.js");
 assert.match(rules,/match \/contributions\/\{recordId\} \{\s*allow read: if canFinance\(\);\s*allow create, update: if canFinance\(\);/);
 assert.match(rules,/match \/tables\/\{recordId\} \{\s*allow read: if canReadPlanning\(\);\s*allow create, update: if canOperate\(\);/);
 assert.match(store,/COLLECTIONS\.filter\(name=>name!=="contributions"\|\|this.role!=="coordinator"\)/);
 const projection=store.slice(store.indexOf("publicProjection(settings)"),store.indexOf("async publishPublicDetails"));
 assert.doesNotMatch(projection,/contributions|dietary|checkedIn|tables|receiptLink/);
});
