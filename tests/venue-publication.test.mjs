import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import * as m from "../functions/venue-model.mjs";
import {reviewPublication,assertPublicationReview} from "../functions/venue-publication.mjs";
test("deployed geometry validator is identical to browser model",()=>{
 assert.equal(readFileSync(new URL("../functions/venue-model.mjs",import.meta.url),"utf8"),readFileSync(new URL("../assets/venue-model.js",import.meta.url),"utf8"));
});
function fixture(){
 const p=m.createPlan(),t=m.createObject("round",4,4,{capacity:4,label:"Family"});p.floors[0].objects.push(t);
 const guests=[{id:"g1",name:"Family",seats:3,confirmed:2,rsvp:"Yes",table:"Old family table"},{id:"g2",name:"Friend",seats:1,confirmed:0,rsvp:"Pending",table:""}];
 const make=(a)=>({revision:2,geometry:JSON.stringify(p),assignments:JSON.stringify(a)});
 return {p,t,guests,make};
}
test("review blocks missing confirmed seats, incomplete legacy migration and invalid occupancy",()=>{
 const {t,guests,make}=fixture();
 const r=reviewPublication(make([]),null,guests).review;
 assert.equal(r.canPublish,false);assert.ok(r.issues.some(i=>i.code==="confirmed-missing"));assert.ok(r.issues.some(i=>i.code==="legacy-missing"));
 assert.throws(()=>reviewPublication(make([{guestId:"g1",seatId:t.seats[0].id},{guestId:"g2",seatId:t.seats[0].id}]),null,guests),/already assigned/);
 assert.equal(reviewPublication(make([{guestId:"archived",seatId:t.seats[0].id}]),null,guests).review.canPublish,false);
});
test("valid publication is reviewed without mutating source; stale review rejects changes",()=>{
 const {t,guests,make}=fixture(),draft=make(t.seats.slice(0,2).map(s=>({guestId:"g1",seatId:s.id})));
 const r=reviewPublication(draft,null,guests);
 assert.equal(r.review.canPublish,true);assert.equal(r.review.summary.confirmed,2);assert.equal(r.review.summary.unassignedConfirmed,0);
 assert.equal(r.review.warningCount,1);assertPublicationReview(r,r.review.token,2);
 assert.throws(()=>assertPublicationReview(reviewPublication(draft,{revision:1},guests),r.review.token,2),/changed/);
 assert.throws(()=>assertPublicationReview(reviewPublication(draft,null,[{...guests[0],confirmed:3},guests[1]]),r.review.token,2),/changed/);
 assert.throws(()=>assertPublicationReview(reviewPublication(draft,null,guests),r.review.token,3),/changed/);
 assert.equal(JSON.parse(draft.assignments).length,2);
});
test("declined seats are advisory; pending legacy assignments cannot silently disappear",()=>{
 const {t,guests,make}=fixture();
 const a=make([{guestId:"g1",seatId:t.seats[0].id}]);
 const declined=reviewPublication(a,null,[{...guests[0],rsvp:"No"},guests[1]]).review;
 assert.ok(declined.canPublish);assert.ok(declined.issues.some(i=>i.code==="declined"));
 const pending=reviewPublication(a,null,[{...guests[0],rsvp:"Pending"},guests[1]]).review;
 assert.equal(pending.canPublish,false);
});

test("publication rejects over-reservation and malformed geometry",()=>{
 const {t,guests,make}=fixture();
 const draft=make(t.seats.map(s=>({guestId:"g1",seatId:s.id})));
 assert.ok(reviewPublication(draft,null,guests).review.issues.some(i=>i.code==="over-reservation"));
 const raw=JSON.parse(draft.geometry);raw.floors[0].objects[0].type="__proto__";
 assert.throws(()=>reviewPublication({...draft,geometry:JSON.stringify(raw)},null,guests),/Unknown venue/);
});
test("callable retains previous approved snapshot and does not update guest records",()=>{
 const source=readFileSync(new URL("../functions/index.js",import.meta.url),"utf8").split("exports.reviewVenuePublication =")[1];
 assert.ok(source);
 assert.match(source,/tx\.set\(previousRef,current\.data\(\)\)/);
 assert.match(source,/tx\.set\(currentRef,/);
 assert.match(source,/tx\.get\(wedding\.collection\("guests"\)/);
 assert.match(source,/assertPublicationReview\(result,request\.data\.reviewToken,draftRevision\)/);
 assert.doesNotMatch(source,/tx\.(update|delete)\(/);
});
