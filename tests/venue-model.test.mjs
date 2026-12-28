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

test("guest profile edits the same exact seat IDs without removing seats at other tables",()=>{
 const p=m.createPlan(),a=m.createObject("round",4,4,{capacity:4}),b=m.createObject("rectangle",8,4,{capacity:4});p.floors[0].objects.push(a,b);
 const guests=[{id:"g1",seats:3},{id:"g2",seats:1}];
 let rows=m.draftAssign(p,[],guests,"g1",[a.seats[0].id,b.seats[0].id]);
 rows=m.draftAssign(p,rows,guests,"g2",[a.seats[1].id]);
 assert.throws(()=>m.replaceGuestObjectSeats(p,rows,guests,"g1",a.id,[a.seats[1].id]),/already assigned/);
 assert.throws(()=>m.replaceGuestObjectSeats(p,rows,guests,"g1",a.id,[b.seats[2].id]),/this object/);
 rows=m.replaceGuestObjectSeats(p,rows,guests,"g1",a.id,[a.seats[2].id]);
 a.label="Renamed table";
 assert.deepEqual(m.guestSeatLocations(p,rows,"g1").map(x=>[x.objectName,x.seats]),[["Renamed table",[3]],[b.label,[1]]]);
 rows=m.replaceGuestObjectSeats(p,rows,guests,"g1",a.id,[]);
 assert.equal(m.guestSeatLocations(p,rows,"g1").length,1);
});
test("legacy migration is a preview, skips ambiguity, declined parties and insufficient capacity",()=>{
 const p=m.createPlan(),a=m.createObject("round",4,4,{capacity:3,label:"Family"}),b=m.createObject("round",8,4,{capacity:2,label:"Duplicate"}),c=m.createObject("round",8,8,{capacity:2,label:"Duplicate"});
 p.floors[0].objects.push(a,b,c);
 const guests=[{id:"one",name:"One",table:" family ",seats:2,rsvp:"Yes"},{id:"two",table:"Family",seats:2},{id:"three",table:"Duplicate",seats:1},{id:"four",table:"Missing",seats:1},{id:"five",table:"Family",seats:1,rsvp:"No"}];
 const tables=[{name:"Family"},{name:"Duplicate"},{name:"Missing"}],original=[];
 const result=m.previewLegacySeating(p,original,guests,tables);
 assert.equal(result.added,2);assert.deepEqual(original,[]);
 assert.deepEqual(result.rows.map(r=>r.status),["Ready","Review","Review","Review","Review"]);
 assert.match(result.rows[1].reason,/Insufficient/);assert.match(result.rows[2].reason,/Multiple/);
 assert.match(result.rows[3].reason,/No matching/);assert.match(result.rows[4].reason,/Declined/);
 assert.equal(m.previewLegacySeating(p,result.assignments,guests,tables).added,0);
});

test("architectural segments use real distance, midpoint and rotation",()=>{
 const a={x:1,y:2},b={x:4,y:6},w=m.wallFromPoints(a,b,.15);
 assert.equal(w.w,5);assert.equal(w.h,.15);assert.equal(w.x,2.5);assert.equal(w.y,4);
 assert.ok(Math.abs(w.angle-53.130102354)<.00001);
 assert.throws(()=>m.wallFromPoints(a,a),/10 cm/);
});
test("reusable presets retain dimensions and side counts, not occupied seat IDs",()=>{
 const p=m.createPlan(),o=m.createObject("banquet",3,3,{w:4,h:.9,arrangement:"sides",sides:[6,4,1,0]});
 const preset=m.createPreset(o,"Long family table");p.presets.push(preset);
 const roundTrip=m.validatePlan(JSON.parse(JSON.stringify(p)));
 assert.deepEqual(roundTrip.presets,p.presets);
 const a=m.instantiatePreset(preset,5,5),b=m.instantiatePreset(preset,7,7);
 assert.equal(a.w,4);assert.deepEqual(a.sides,[6,4,1,0]);assert.equal(a.seats.length,11);
 assert.ok(a.seats.every(s=>!o.seats.some(t=>s.id===t.id)&&!b.seats.some(t=>s.id===t.id)));
 assert.equal(a.locked,false);
});
test("moving furniture to another floor retains seat identity and assignment",()=>{
 const p=m.createPlan(),o=m.createObject("round",4,4),f=m.createFloor("Upper floor",8,8);
 p.floors[0].objects.push(o);p.floors.push(f);
 const a=[{guestId:"g1",seatId:o.seats[0].id}];
 m.moveObjectToFloor(p,o.id,f.id);
 assert.equal(p.floors[0].objects.length,0);assert.deepEqual(f.objects[0].seats,o.seats);
 assert.equal(m.guestSeatLocations(p,a,"g1")[0].floorName,"Upper floor");
 assert.deepEqual(m.validateDraftAssignments(p,a),a);
 f.objects[0].locked=true;assert.throws(()=>m.moveObjectToFloor(p,o.id,p.floors[0].id),/Unlock/);
});

test("rotated canvas resize and rotation preserve all seat IDs",()=>{
 const o=m.createObject("rectangle",5,5,{w:2,h:1,angle:90,capacity:6});
 const resized=m.resizeFromHandle(o,{x:4,y:7},.1);
 assert.equal(resized.w,4);assert.equal(resized.h,2);assert.deepEqual(resized.seats,o.seats);
 const rotated=m.rotateFromHandle(resized,{x:7,y:5},15);assert.equal(rotated.angle,90);
 const round=m.createObject("round",5,5,{capacity:8});const r=m.resizeFromHandle(round,{x:6,y:6},.1);
 assert.equal(r.w,r.h);assert.deepEqual(r.seats,round.seats);
 assert.throws(()=>m.resizeFromHandle({...o,locked:true},{x:4,y:7}),/Unlock/);
});
test("alignment and equal center spacing preserve objects and reject locked selections",()=>{
 const f=m.createFloor(),a=m.createObject("round",2,2),b=m.createObject("round",4,4),c=m.createObject("round",8,6);f.objects=[a,b,c];
 const ids=f.objects.map(o=>o.id),seats=f.objects.map(o=>m.clone(o.seats));
 m.alignObjects(f,ids,"y");assert.deepEqual(f.objects.map(o=>o.y),[4,4,4]);
 m.alignObjects(f,ids,"x",true);assert.deepEqual(f.objects.map(o=>o.x),[2,5,8]);
 assert.deepEqual(f.objects.map(o=>o.seats),seats);
 b.locked=true;assert.throws(()=>m.alignObjects(f,ids,"x"),/Unlock/);
});
test("advisory warnings include chair footprints, rotated furniture and boundaries",()=>{
 const f=m.createFloor("Hall",10,10),a=m.createObject("round",2,2,{w:1.8,capacity:8}),b=m.createObject("rectangle",4,2,{w:1,h:1,angle:45,capacity:0}),c=m.createObject("stage",9.5,8,{w:3,h:2}),d=m.createObject("wall",5,0,{w:10,h:.2}),e=m.createObject("door",5,0);
 f.objects=[a,b,c,d,e];
 const result=m.layoutWarnings(f);assert.ok(result.warnings.some(w=>w.kind==="overlap"&&w.ids.includes(a.id)&&w.ids.includes(b.id)));
 assert.ok(result.warnings.some(w=>w.kind==="boundary"&&w.ids.includes(c.id)));
 assert.ok(!result.warnings.some(w=>w.ids.includes(e.id)));
 assert.equal(m.footprintsOverlap(m.objectFootprint(a),m.objectFootprint({...b,x:8,y:8})),false);
});

test("reference scale calibration preserves aspect ratio and anchors the first point",()=>{
 const f=m.createFloor("Hall",20,10),r=m.fitReference(f,{data:"data:image/jpeg;base64,/9j/AA==",pixelWidth:1000,pixelHeight:500});
 assert.equal(r.width,20);assert.equal(m.referenceHeight(r),10);
 const next=m.calibrateReference(r,{x:2,y:2},{x:7,y:2},10);
 assert.equal(next.width,40);assert.equal(next.x,-2);assert.equal(next.y,-2);assert.equal(next.calibrated,true);
 const p=m.createPlan();p.floors[0].reference=next;
 const o=m.createObject("round",4,4);p.floors[0].objects.push(o);
 assert.deepEqual(m.validatePlan(JSON.parse(JSON.stringify(p))),p);
 assert.throws(()=>m.calibrateReference(r,{x:-1,y:0},{x:3,y:0},5),/on the visible/);
 assert.throws(()=>m.validateReference({...r,data:"https://example.test/plan.svg"}),/JPEG/);
 assert.throws(()=>m.validateReference({...r,data:"data:image/svg+xml;base64,AAAA"}),/JPEG/);
 assert.throws(()=>m.validateReference({...r,data:"data:image/jpeg;base64,/9j/"+"A".repeat(110000)}),/oversized/);
});
test("reference budgets apply across floors without changing seat identity",()=>{
 const p=m.createPlan();p.floors.push(m.createFloor("Upper"),m.createFloor("Garden"));
 const image={data:"data:image/jpeg;base64,/9j/"+"A".repeat(80000),pixelWidth:800,pixelHeight:400};
 for(const f of p.floors)f.reference=m.fitReference(f,image);
 assert.throws(()=>m.validatePlan(p),/image budget/);
 delete p.floors[2].reference;assert.equal(m.validateReferenceBudget(p),true);
});
