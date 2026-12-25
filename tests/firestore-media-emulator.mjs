import {readFileSync} from "node:fs";
import {initializeTestEnvironment,assertSucceeds,assertFails} from "@firebase/rules-unit-testing";
import {doc,collection,getDoc,getDocs,setDoc,serverTimestamp} from "firebase/firestore";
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
 const coordinator=env.authenticatedContext("coordinator",{firebase:{sign_in_provider:"google.com"}}).firestore();
 const finance=env.authenticatedContext("finance",{firebase:{sign_in_provider:"google.com"}}).firestore();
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
}finally{await env.cleanup();}
