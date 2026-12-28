import {readFileSync} from "node:fs";
import {webcrypto} from "node:crypto";
import test from "node:test";
import assert from "node:assert/strict";
if(!globalThis.crypto)globalThis.crypto=webcrypto;
const m=await import("data:text/javascript;base64,"+Buffer.from(readFileSync(new URL("../assets/venue-model.js",import.meta.url))).toString("base64"));
test("dimensions and capacity are independent; IDs survive resize and move",()=>{
 const a=m.createObject("round",3,4,{w:1.2,capacity:6});
 const b=m.configureObject(a,{w:1.8,x:6,angle:90,capacity:6});
 assert.equal(b.h,1.8);assert.deepEqual(b.seats,a.seats);assert.equal(b.id,a.id);
 const c=m.configureObject(b,{capacity:10});assert.equal(c.seats.length,10);assert.deepEqual(c.seats.slice(0,6),a.seats);
});
test("long tables support explicit side counts and one-sided presidential seating",()=>{
 const a=m.createObject("banquet",5,5,{w:3,h:.9,arrangement:"sides",sides:[5,5,1,1]});
 assert.equal(a.seats.length,12);assert.equal(m.seatPositions(a).length,12);
 assert.equal(m.seatPositions(a).filter(s=>s.y<-.45).length,5);
 const b=m.createObject("presidential",5,5);assert.ok(m.seatPositions(b).every(s=>s.y<0));
});
test("duplicate tables receive new table and chair IDs; invalid sizes rejected",()=>{
 const a=m.createObject("round",5,5),b=m.duplicateObject(a);
 assert.notEqual(a.id,b.id);assert.ok(b.seats.every(s=>!a.seats.some(t=>t.id===s.id)));
 assert.throws(()=>m.configureObject(a,{w:0}));
 assert.throws(()=>m.configureObject(a,{capacity:1.5}));
});
test("multiple floors round-trip; import rejects duplicate IDs",()=>{
 const p=m.createPlan();p.floors.push(m.createFloor("Second floor",12,8));
 p.floors[0].objects.push(m.createObject("round",4,4));p.floors[1].objects.push(m.createObject("stairs",3,3));
 assert.deepEqual(m.validatePlan(JSON.parse(JSON.stringify(p))),p);
 p.floors[1].objects.push(p.floors[0].objects[0]);assert.throws(()=>m.validatePlan(p),/duplicate/);
});

test("seating assignments reject double booking, missing chairs and excess party size",()=>{
 const p=m.createPlan(),a=m.createObject("round",4,4,{capacity:4});p.floors[0].objects.push(a);
 const guests=[{id:"family",seats:2,rsvp:"Pending"},{id:"friend",seats:1,rsvp:"Yes"}];
 const assigned=m.assignSeats(p,[],guests,"family",a.seats.slice(0,2).map(s=>s.id));
 assert.equal(m.availableSeats(p,assigned,a.id).length,2);
 assert.throws(()=>m.assignSeats(p,assigned,guests,"friend",[a.seats[0].id]),/already assigned/);
 assert.throws(()=>m.assignSeats(p,assigned,guests,"family",[a.seats[2].id]),/reserved seats/);
 const resized=m.clone(p);resized.floors[0].objects[0]=m.configureObject(a,{w:1.8,x:6,angle:90});
 assert.equal(m.validateAssignments(resized,assigned,guests),true);
 resized.floors[0].objects[0]=m.configureObject(a,{capacity:1});
 assert.throws(()=>m.validateAssignments(resized,assigned,guests),/missing/);
 assert.equal(m.validateAssignments(p,assigned,[{...guests[0],rsvp:"No"},guests[1]]),true);
});

test("draft assignments tolerate archived parties for recovery, prevent conflicts and preserve stable seat IDs",()=>{
 const p=m.createPlan(),table=m.createObject("round",4,4,{capacity:4});p.floors[0].objects.push(table);
 const guests=[{id:"g1",name:"Family",seats:2,rsvp:"Yes",confirmed:1},{id:"g2",name:"Friend",seats:1,rsvp:"Pending"}];
 const a=m.draftAssign(p,[],guests,"g1",table.seats.slice(0,2).map(s=>s.id));
 assert.equal(m.draftSeatingSummary(p,a,guests).parties[0].confirmed,1);
 assert.equal(m.draftSeatingSummary(p,a,[]).unavailable,2);
 assert.throws(()=>m.draftAssign(p,a,guests,"g2",[table.seats[0].id]),/already assigned/);
 assert.throws(()=>m.draftAssign(p,a,guests,"g1",[table.seats[2].id]),/reserved/);
 const resized=m.clone(p);resized.floors[0].objects[0]=m.configureObject(table,{capacity:1});
 assert.throws(()=>m.validateDraftAssignments(resized,a),/missing/);
});
