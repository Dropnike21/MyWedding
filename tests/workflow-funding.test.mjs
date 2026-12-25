import {readFileSync} from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
const planner=read("assets/planner.js");
const num=x=>Number.isFinite(Number(x))?Number(x):0;
const active=x=>(x||[]).filter(r=>!r.archived);
const extract=(start,end)=>planner.slice(planner.indexOf(start),planner.indexOf(end));
const funding=new Function("num",extract("function fundingPlan","function ensureBudgetCategory")+"\nreturn fundingPlan;")(num);
const guest=new Function("active","num",extract("function guestAttendanceSummary","function openTasks")+"\nreturn {guestAttendanceSummary,guestMatchesFilter,planningDeadlines};")(active,num);
test("cash-flow distinguishes available funds, future contributions, dated obligations and undated balances",()=>{
 const p=funding({civilCashAvailable:10000,civilMonthlyAngela:2000,civilMonthlyJoseph:3000,date:"2027-03-15"},40000,5000,[{dueDate:"2026-12-20",amount:4000},{dueDate:"2027-02-01",amount:10000}],"2026-12-25");
 assert.equal(p.gap,10000);
 assert.equal(p.monthlyNeeded,8333.34);
 assert.equal(p.undated,21000);
 assert.equal(p.rows[0].balance,6000);
 assert.equal(p.rows[2].balance,6000);
 assert.equal(p.rows[0].incoming,0);
});
test("unknown cash does not masquerade as a confirmed savings balance",()=>{
 assert.equal(funding({date:""},3000,1000,[],"2026-12-25").known,false);
 assert.equal(funding({civilCashAvailable:0},3000,1000,[],"2026-12-25").known,true);
});
test("guest filters distinguish sent invitations from actual RSVP responses",()=>{
 const guests=[{id:"g",seats:4,rsvp:"Yes",confirmed:2,invitationSentDate:"2026-12-20"},{id:"p",seats:2,rsvp:"Pending",invitationSentDate:"2026-12-22"},{id:"a",seats:10,archived:true}];
 const s=guest.guestAttendanceSummary(guests);
 assert.equal(s.parties,2);assert.equal(s.confirmed,2);assert.equal(s.followups,1);assert.equal(s.sent,2);
 assert.ok(guest.guestMatchesFilter(guests[1],"Follow up"));
 assert.ok(guest.guestMatchesFilter({},"Unsent"));
 assert.ok(guest.guestMatchesFilter({},"Pending"));
 assert.match(planner,/This does not send a message/);
});
test("deadline center excludes completed or cancelled work and links to source records",()=>{
 const rows=guest.planningDeadlines({guests:[{id:"g",name:"Family",rsvp:"Pending",invitationSentDate:"2026-12-20",followUpDate:"2026-12-29"}],tasks:[{id:"t",title:"Venue",status:"Not started",dueDate:"2026-12-24"},{id:"done",title:"Done",status:"Done",dueDate:"2026-12-20"}],vendors:[{id:"v",name:"Venue",status:"Considering",reserveBy:"2027-01-02"},{id:"c",name:"Cancelled",status:"Cancelled",reserveBy:"2026-12-20"}],expenses:[{id:"e",name:"Rings",expectedCost:1000,paid:200,dueDate:"2027-01-03",pickupDate:"2027-01-04"}],payments:[{id:"p",vendorId:"v",description:"Deposit",status:"Due",dueDate:"2027-01-01"}],decisions:[]});
 assert.equal(rows.length,6);assert.equal(rows[0].id,"t");assert.ok(rows.some(x=>x.view==="budget"&&x.id==="p"));
});
test("guest refresh is read-only and funding data is never projected to public details",()=>{
 const store=read("assets/planner-firestore.js");
 const refresh=store.slice(store.indexOf("async refreshGuests"),store.indexOf("publicProjection(settings)"));
 assert.match(refresh,/await this.pending/);assert.match(refresh,/getDocs/);assert.doesNotMatch(refresh,/setDoc|writeBatch/);
 const projection=store.slice(store.indexOf("publicProjection(settings)"),store.indexOf("async publishPublicDetails"));
 assert.doesNotMatch(projection,/civilCashAvailable|civilMonthlyAngela|civilMonthlyJoseph/);
});
