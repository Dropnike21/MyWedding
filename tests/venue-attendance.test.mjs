import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const url=s=>"data:text/javascript;base64,"+Buffer.from(s).toString("base64");
const model=url(readFileSync(new URL("../assets/venue-model.js",import.meta.url),"utf8"));
const summary=url(readFileSync(new URL("../assets/venue-approved-summary.js",import.meta.url),"utf8").replace("./venue-model.js?v=7",model));
const {tableAttendanceState}=await import(url(readFileSync(new URL("../assets/venue-attendance.js",import.meta.url),"utf8").replace("./venue-model.js?v=7",model).replace("./venue-approved-summary.js?v=1",summary)));
test("attendance colors never imply specific occupied chairs for split parties",()=>{
 const base={assigned:6,confirmed:4,checkedIn:0};
 assert.equal(tableAttendanceState(base),"expected");assert.equal(tableAttendanceState({...base,checkedIn:2}),"partial");assert.equal(tableAttendanceState({...base,checkedIn:4}),"arrived");
 assert.equal(tableAttendanceState({...base,partyLevelOnly:true,confirmed:null,checkedIn:null}),"party-level");
 assert.equal(tableAttendanceState({...base,declined:1}),"review");assert.equal(tableAttendanceState({...base,assigned:0}),"free");assert.equal(tableAttendanceState({...base,confirmed:0}),"pending");
});
