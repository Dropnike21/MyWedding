import {readFileSync} from "node:fs";
import {initializeTestEnvironment,assertSucceeds,assertFails} from "@firebase/rules-unit-testing";
import {doc,collection,getDoc,getDocs,setDoc,runTransaction,serverTimestamp} from "firebase/firestore";
import test from "node:test";
import assert from "node:assert/strict";
const rules=readFileSync(new URL("../firestore.rules",import.meta.url),"utf8");
const ownerEmail=rules.match(/request\.auth\.token\.email == "([^"]+)"/)?.[1];
assert.ok(ownerEmail,"Default owner fixture must match source rule");
const env=await initializeTestEnvironment({projectId:"demo-my-wedding",firestore:{rules}});
try{
 await env.withSecurityRulesDisabled(async context=>{
  const db=context.firestore();
  for(const role of ["coordinator","finance"])await setDoc(doc(db,"organizers",role),{active:true,role});
 });
 const owner=env.authenticatedContext("owner",{email:ownerEmail,email_verified:true,firebase:{sign_in_provider:"google.com"}}).firestore();
 const guest=env.authenticatedContext("guest",{firebase:{sign_in_provider:"anonymous"}}).firestore();
 const visitor=env.unauthenticatedContext().firestore();
 const coordinator=env.authenticatedContext("coordinator",{email:"coordinator@example.test",email_verified:true,firebase:{sign_in_provider:"google.com"}}).firestore();
 const finance=env.authenticatedContext("finance",{email:"finance@example.test",email_verified:true,firebase:{sign_in_provider:"google.com"}}).firestore();
 const media=(db,slot)=>doc(db,"publicWeddingMedia",slot);
 const image=()=>({src:"assets/photos/hero-desktop.webp",caption:"Wedding portrait",colors:"",updatedAt:serverTimestamp()});
 await test("real Firestore rules: owner may publish media; guest and other roles may not",async()=>{
  await assertSucceeds(setDoc(media(owner,"heroDesktop"),image()));
  for(const db of [guest,visitor,coordinator,finance])await assertFails(setDoc(media(db,"heroDesktop"),image()));
  await assertSucceeds(getDoc(media(visitor,"heroDesktop")));
  await assertSucceeds(getDoc(media(guest,"heroDesktop")));
  await assertFails(getDocs(collection(visitor,"publicWeddingMedia")));
  await assertFails(getDoc(media(visitor,"notASlot")));
  await assertFails(getDoc(doc(visitor,"weddings","main")));
 });
 await test("real Firestore rules: reject invalid fields, external sources, size and palettes",async()=>{
  await assertFails(setDoc(media(owner,"notASlot"),image()));
  await assertFails(setDoc(media(owner,"heroDesktop"),{...image(),privateNote:"not allowed"}));
  await assertFails(setDoc(media(owner,"heroDesktop"),{...image(),src:"https://example.com/photo.jpg"}));
  await assertFails(setDoc(media(owner,"heroDesktop"),{...image(),src:"data:image/svg+xml;base64,AAAA"}));
  await assertFails(setDoc(media(owner,"heroDesktop"),{...image(),src:"data:image/jpeg;base64,"+"A".repeat(180000)}));
  await assertFails(setDoc(media(owner,"heroDesktop"),{...image(),colors:"#FFFFFF"}));
  await assertFails(setDoc(media(owner,"palette"),{...image(),src:"",colors:"red"}));
  await assertSucceeds(setDoc(media(owner,"palette"),{...image(),src:"",colors:"#AABBCC,#123456"}));
  await assertSucceeds(setDoc(media(owner,"attire1"),{...image(),src:"data:image/jpeg;base64,/9j/AA=="}));
 });
 await test("private venue draft: only owner/coordinator, revision checks and bounded payload",async()=>{
  const draft=db=>doc(db,"weddings","main","venueDrafts","working");
  const payload=(uid,revision)=>({revision,geometry:JSON.stringify({version:1,floors:[]}),assignments:"[]",updatedBy:uid,updatedAt:serverTimestamp()});
  for(const [db,uid] of [[guest,"guest"],[visitor,"visitor"],[finance,"finance"]]){
    await assertFails(getDoc(draft(db)));await assertFails(setDoc(draft(db),payload(uid,1)));
  }
  await assertFails(setDoc(draft(owner),payload("owner",2)));
  await assertSucceeds(setDoc(draft(owner),payload("owner",1)));
  await assertSucceeds(getDoc(draft(coordinator)));
  await assertFails(setDoc(draft(coordinator),payload("coordinator",1)));
  await assertFails(setDoc(draft(coordinator),payload("owner",2)));
  await assertFails(setDoc(draft(coordinator),{...payload("coordinator",2),geometry:"x".repeat(350001)}));
  await assertFails(setDoc(draft(coordinator),{...payload("coordinator",2),guests:[]}));
  await assertFails(setDoc(draft(coordinator),{...payload("coordinator",2),assignments:"x".repeat(100001)}));
  await assertSucceeds(setDoc(draft(coordinator),payload("coordinator",2)));
  await assertFails(getDoc(draft(finance)));await assertFails(getDoc(draft(guest)));
 });
 await test("named layout snapshots are private, bounded and independently revisioned",async()=>{
  const ref=(db,id="layout-1")=>doc(db,"weddings","main","venueAlternatives",id);
  const payload=(uid,revision,name="Reception A")=>({name,revision,geometry:'{"version":1}',assignments:"[]",updatedBy:uid,updatedAt:serverTimestamp()});
  for(const [db,uid] of [[guest,"guest"],[visitor,"visitor"],[finance,"finance"]]){
    await assertFails(getDoc(ref(db)));await assertFails(getDocs(collection(db,"weddings","main","venueAlternatives")));await assertFails(setDoc(ref(db),payload(uid,1)));
  }
  await assertFails(setDoc(ref(owner,"layout-7"),payload("owner",1)));
  await assertFails(setDoc(ref(owner),payload("owner",2)));
  await assertFails(setDoc(ref(owner),payload("owner",1,"")));
  await assertSucceeds(setDoc(ref(owner),payload("owner",1)));
  await assertSucceeds(setDoc(ref(coordinator,"layout-2"),payload("coordinator",1,"Ceremony")));
  await assertSucceeds(getDocs(collection(owner,"weddings","main","venueAlternatives")));
  await assertFails(setDoc(ref(coordinator),payload("coordinator",1)));
  await assertFails(setDoc(ref(coordinator),{...payload("coordinator",2),assignments:"x".repeat(100001)}));
  await assertFails(setDoc(ref(coordinator),{...payload("coordinator",2),official:true}));
  await assertSucceeds(setDoc(ref(coordinator),payload("coordinator",2,"Reception B")));
  assert.equal((await getDoc(ref(owner,"layout-2"))).data().revision,1);
  assert.equal((await getDoc(doc(owner,"weddings","main","venueDrafts","working"))).data().revision,2);
 });
 await test("approved layouts cannot be written directly even by owners",async()=>{
  const ref=(db,id="current")=>doc(db,"weddings","main","venueApproved",id);
  await env.withSecurityRulesDisabled(async ctx=>{await setDoc(ref(ctx.firestore()),{revision:1,geometry:"{}",assignments:"[]"});});
  for(const db of [owner,coordinator]){
    await assertSucceeds(getDoc(ref(db)));await assertFails(setDoc(ref(db),{revision:2}));await assertFails(setDoc(ref(db,"previous"),{revision:1}));
  }
  for(const db of [guest,visitor,finance]){await assertFails(getDoc(ref(db)));await assertFails(setDoc(ref(db),{revision:2}));}
 });
 await test("two organizers cannot overwrite a competing manual check-in transaction",async()=>{
  const {verifyCheckInWrite}=await import("data:text/javascript;base64,"+Buffer.from(readFileSync(new URL("../assets/planner-checkin.js",import.meta.url),"utf8")).toString("base64"));
  const ref=db=>doc(db,"weddings","main","guests","checkin-fixture");
  const prior={name:"Synthetic party",seats:4,confirmed:3,rsvp:"Yes",checkedIn:0};
  await assertSucceeds(setDoc(ref(owner),prior));
  const save=(db,count,expected=prior)=>runTransaction(db,async tx=>{
   const snap=await tx.get(ref(db));verifyCheckInWrite(expected,snap.data(),{checkedIn:count});
   tx.update(ref(db),{checkedIn:count,updatedAt:serverTimestamp()});
  });
  const results=await Promise.allSettled([save(owner,1),save(coordinator,2)]);
  assert.equal(results.filter(r=>r.status==="fulfilled").length,1);
  assert.equal(results.filter(r=>r.status==="rejected"&&r.reason.code==="attendance-conflict").length,1);
  const final=(await getDoc(ref(owner))).data();assert.ok([1,2].includes(final.checkedIn));assert.equal(final.confirmed,3);
  // Use the current revision so the application conflict guard does not
  // mask the server-side authorization test.
  await assertFails(save(finance,3,final));
  await assertFails(setDoc(ref(finance),{checkedIn:3},{merge:true}));
  assert.deepEqual((await getDoc(ref(owner))).data(),final);
 });
}finally{await env.cleanup();}
