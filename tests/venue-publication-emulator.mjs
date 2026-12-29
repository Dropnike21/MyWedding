// Run only against the isolated demo project Firestore emulator. Invokes the
// actual exported callable handler, not the network/Auth transport wrapper.
import test from "node:test";
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import * as model from "../functions/venue-model.mjs";
if(!/^((127\.0\.0\.1|localhost):\d+|\[::1\]:\d+)$/.test(process.env.FIRESTORE_EMULATOR_HOST||""))throw Error("Local Firestore emulator required.");
const project="demo-my-wedding-publication";
process.env.GCLOUD_PROJECT=project;
process.env.GOOGLE_CLOUD_PROJECT=project;
process.env.FIREBASE_CONFIG=JSON.stringify({projectId:project});
const require=createRequire(new URL("../functions/index.js",import.meta.url));
const {getFirestore}=require("firebase-admin/firestore");
const {deleteApp,getApps}=require("firebase-admin/app");
const {reviewVenuePublication}=require("./index.js");
const db=getFirestore(),w=db.collection("weddings").doc("main");
const working=w.collection("venueDrafts").doc("working"),current=w.collection("venueApproved").doc("current"),previous=w.collection("venueApproved").doc("previous"),guest=w.collection("guests").doc("family");
const auth=(uid,provider="google.com",verified=true)=>({uid,token:{email:uid+"@example.test",email_verified:verified,firebase:{sign_in_provider:provider}}});
const owner=auth("test-owner"),coordinator=auth("test-coordinator"),finance=auth("test-finance"),anonymous=auth("anonymous","anonymous",false);
const call=(actor,data)=>reviewVenuePublication.run({auth:actor,data});
const preview={action:"preview",draftRevision:1};
const publish=r=>({action:"publish",draftRevision:r.draftRevision,reviewToken:r.token,confirmed:true});
try{
 await test("actual approval callable enforces roles, atomically versions snapshots and rejects stale reviews",async()=>{
  const plan=model.createPlan(),o=model.createObject("round",4,4,{capacity:4});
  plan.floors[0].objects.push(o);
  const assignments=o.seats.slice(0,2).map(s=>({guestId:"family",seatId:s.id}));
  const original={name:"Synthetic family",seats:3,confirmed:2,rsvp:"Yes",table:"Legacy",checkedIn:0};
  const table=w.collection("tables").doc("legacy");
  await Promise.all([
   ...[["test-owner","owner"],["test-coordinator","coordinator"],["test-finance","finance"]].map(([uid,role])=>db.collection("organizers").doc(uid).set({active:true,role})),
   guest.set(original),table.set({name:"Legacy",capacity:4}),working.set({revision:1,geometry:JSON.stringify(plan),assignments:JSON.stringify(assignments)})
  ]);
  await assert.rejects(call(undefined,preview),{code:"unauthenticated"});
  for(const a of [coordinator,finance,anonymous,auth("unknown"),auth("test-owner","google.com",false)])await assert.rejects(call(a,preview),{code:"permission-denied"});
  const r=await call(owner,preview);assert.ok(r.canPublish);assert.equal(r.approvedRevision,0);assert.equal((await current.get()).exists,false);
  await guest.update({confirmed:3});
  await assert.rejects(call(owner,publish(r)),{code:"failed-precondition"});
  assert.equal((await current.get()).exists,false);
  const blocked=await call(owner,preview);assert.equal(blocked.canPublish,false);
  await assert.rejects(call(owner,publish(blocked)),{code:"failed-precondition"});
  await guest.set(original);
  const ready=await call(owner,preview);
  const results=await Promise.allSettled([call(owner,publish(ready)),call(owner,publish(ready))]);
  assert.equal(results.filter(r=>r.status==="fulfilled").length,1);
  assert.equal(results.filter(r=>r.status==="rejected"&&r.reason.code==="failed-precondition").length,1);
  const first=(await current.get()).data();assert.equal(first.revision,1);assert.deepEqual(JSON.parse(first.assignments),model.validateDraftAssignments(plan,assignments));
  assert.equal((await previous.get()).exists,false);
  plan.floors[0].objects[0].label="Renamed family table";
  await working.set({revision:2,geometry:JSON.stringify(plan),assignments:JSON.stringify(assignments)});
  await assert.rejects(call(owner,preview),{code:"failed-precondition"});
  const second=await call(owner,{action:"preview",draftRevision:2});
  assert.equal((await call(owner,publish(second))).revision,2);
  assert.deepEqual((await previous.get()).data(),first);
  assert.equal((await current.get()).data().revision,2);
  assert.deepEqual((await guest.get()).data(),original);
  assert.deepEqual((await table.get()).data(),{name:"Legacy",capacity:4});
  assert.equal((await working.get()).data().revision,2);
 });
}finally{await Promise.all(getApps().map(deleteApp));}
