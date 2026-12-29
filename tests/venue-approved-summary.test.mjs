import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const moduleUrl=source=>"data:text/javascript;base64,"+Buffer.from(source).toString("base64");
const model=moduleUrl(readFileSync(new URL("../assets/venue-model.js",import.meta.url),"utf8"));
const m=await import(model);
const {approvedSeating,seatLocationLabel}=await import(moduleUrl(readFileSync(new URL("../assets/venue-approved-summary.js",import.meta.url),"utf8").replace("./venue-model.js?v=7",model)));
test("approved projection counts seats by stable IDs and never invents split party check-ins",()=>{
 const plan=m.createPlan(),floor=plan.floors[0],a=m.createObject("round",3,3,{label:"Family",capacity:4}),b=m.createObject("rectangle",8,3,{label:"Family",capacity:4});
 floor.objects.push(a);const upper=m.createFloor("Upper");upper.objects.push(b);plan.floors.push(upper);
 const records=[{id:"g1",seats:3,rsvp:"Yes",confirmed:3,checkedIn:2,table:"old name"},{id:"g2",seats:1,rsvp:"Yes",confirmed:1,checkedIn:1},{id:"g3",seats:2,rsvp:"Yes",confirmed:2,checkedIn:0},{id:"g4",seats:1,rsvp:"No"},{id:"old",archived:true}];
 const assignments=[{guestId:"g1",seatId:a.seats[0].id},{guestId:"g1",seatId:b.seats[0].id},{guestId:"g1",seatId:b.seats[1].id},{guestId:"g2",seatId:a.seats[1].id},{guestId:"old",seatId:a.seats[2].id},{guestId:"g4",seatId:b.seats[2].id}];
 const snapshot={revision:1,plan,assignments},before=JSON.stringify(snapshot),guestsBefore=JSON.stringify(records),s=approvedSeating(snapshot,records);
 assert.equal(s.capacity,8);assert.equal(s.assigned,6);assert.equal(s.confirmed,6);assert.equal(s.checkedIn,3);assert.equal(s.unassigned,2);
 assert.equal(s.splitParties,1);assert.equal(s.unavailable,1);assert.equal(s.declined,1);
 assert.deepEqual(s.groups.map(g=>[g.assigned,g.free,g.confirmed,g.checkedIn]),[[3,1,null,null],[3,1,null,null]]);
 assert.match(seatLocationLabel(s,"g1"),/Ground floor \/ Family · Seats 1.*Upper \/ Family · Seats 1, 2/);
 assert.equal(seatLocationLabel(s,"g3"),"Unassigned");assert.equal(JSON.stringify(snapshot),before);assert.equal(JSON.stringify(records),guestsBefore);
});
test("single table counts are accurate and live reservation reductions flag excess",()=>{
 const plan=m.createPlan(),a=m.createObject("round",4,4,{capacity:4});plan.floors[0].objects.push(a);
 const assignments=a.seats.slice(0,3).map(s=>({guestId:"g1",seatId:s.id}));
 const summary=approvedSeating({revision:2,plan,assignments},[{id:"g1",seats:2,rsvp:"Yes",confirmed:2,checkedIn:1}]);
 assert.equal(summary.excess,1);assert.equal(summary.groups[0].confirmed,2);assert.equal(summary.groups[0].checkedIn,1);
 assert.throws(()=>approvedSeating({revision:2,plan,assignments:[...assignments,assignments[0]]},[]),/already assigned/);
});
