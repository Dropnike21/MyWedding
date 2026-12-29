import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const {verifyCheckInWrite}=await import("data:text/javascript;base64,"+Buffer.from(readFileSync(new URL("../assets/planner-checkin.js",import.meta.url),"utf8")).toString("base64"));
const prior={seats:4,confirmed:3,rsvp:"Yes",checkedIn:1};
test("attendance update rejects competing edits and changes to reservations",()=>{
 assert.doesNotThrow(()=>verifyCheckInWrite(prior,{...prior,notes:"new note"},{checkedIn:2}));
 for(const current of [{...prior,checkedIn:2},{...prior,confirmed:2},{...prior,seats:3},{...prior,rsvp:"No"},{...prior,archived:true},null])assert.throws(()=>verifyCheckInWrite(prior,current,{checkedIn:2}),{code:"attendance-conflict"});
 assert.throws(()=>verifyCheckInWrite(prior,prior,{checkedIn:4}),{code:"attendance-invalid"});
 assert.doesNotThrow(()=>verifyCheckInWrite(prior,prior,{checkedIn:3}));
 assert.doesNotThrow(()=>verifyCheckInWrite(null,null,{seats:2,confirmed:0,rsvp:"Pending",checkedIn:0}));
 assert.throws(()=>verifyCheckInWrite(null,prior,{checkedIn:0}),{code:"attendance-conflict"});
});
