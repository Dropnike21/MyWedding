import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const url=s=>"data:text/javascript;base64,"+Buffer.from(s).toString("base64");
const model=url(readFileSync(new URL("../assets/venue-model.js",import.meta.url),"utf8"));
const m=await import(model);
const e=await import(url(readFileSync(new URL("../assets/venue-exports.js",import.meta.url),"utf8").replace("./venue-model.js?v=7",model)));
test("supplier export omits private labels, reference images and guest identities; tags agree",()=>{
 const p=m.createPlan(),f=p.floors[0],o=m.createObject("round",4,4,{label:"PRIVATE FAMILY",capacity:8});
 f.name="PRIVATE FLOOR";f.objects.push(o);f.reference=m.fitReference(f,{data:"data:image/jpeg;base64,/9j/AA==",pixelWidth:100,pixelHeight:100});
 const d=e.floorBlueprint(p,f.id);
 assert.match(d.svg,/F1-01/);assert.match(d.svg,/15.00 m/);assert.doesNotMatch(d.svg,/PRIVATE|base64|data-seat|data-object/);
 assert.equal(d.legend[0][0],e.blueprintObjectRows(p)[1][1]);
 assert.ok(e.furnitureInventoryRows(p).some(r=>r[1]==="Table chair"&&r[5]===8));
 assert.equal(e.furnitureInventoryRows(p).filter(r=>r[1]==="Round table")[0][5],1);
});
test("private seating export lists each chair once without revealing contacts or repeating attendance counts",()=>{
 const p=m.createPlan(),o=m.createObject("banquet",4,4,{capacity:4});p.floors[0].objects.push(o);
 const rows=e.privateSeatingRows({revision:2,plan:p,assignments:[{guestId:"g",seatId:o.seats[0].id},{guestId:"g",seatId:o.seats[1].id}]},[{id:"g",name:"=Family",rsvp:"Yes",checkedIn:1,contact:"SECRET",code:"BEARER"}]);
 assert.equal(rows.length,5);assert.equal(rows.filter(r=>r[7]==="Assigned").length,2);assert.equal(rows.filter(r=>r[7]==="Free").length,2);
 const csv=e.csvRows(rows);assert.match(csv,/'=Family/);assert.doesNotMatch(csv,/SECRET|BEARER|Checked in/);
});
