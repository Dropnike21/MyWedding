import {readFileSync} from "node:fs";
import {Script,runInNewContext} from "node:vm";
import test from "node:test";
import assert from "node:assert/strict";
const src=readFileSync(new URL("../assets/guest-camera.js",import.meta.url),"utf8");
const app=readFileSync(new URL("../assets/camera-controls.js",import.meta.url),"utf8");
const authCode=src.slice(src.indexOf("async function callUploadFunction("),src.indexOf("function photoFailureMessage("));
function fixture({missing=false,failOnce=false,changeUid=false}={}){
  const tokens=[],calls=[];
  const user={uid:"guest1",isAnonymous:true,getIdToken:async(force=false)=>{tokens.push(force);if(changeUid)auth.currentUser={uid:"guest2",isAnonymous:true};return "test-token";}};
  const auth={currentUser:missing?null:user,authStateReady:async()=>{}};
  const fn=runInNewContext(authCode+"\ncallUploadFunction",{getGuestClient:()=>({auth}),callGuestFunction:name=>async data=>{calls.push({name,data});if(failOnce&&calls.length===1)throw Object.assign(new Error("401"),{code:"functions/unauthenticated"});return {data:{ok:true}};}});
  return {fn,tokens,calls};
}
test("photo callable checks guest identity before contacting server",async()=>{
  const x=fixture({missing:true});await assert.rejects(x.fn("begin",{},"guest1"),/Guest session unavailable/);assert.equal(x.calls.length,0);
});
test("photo callable refreshes the same guest after a rejected 401",async()=>{
  const x=fixture({failOnce:true});assert.equal((await x.fn("begin",{},"guest1")).ok,true);assert.deepEqual(x.tokens,[false,true]);assert.equal(x.calls.length,2);
});
test("photo callable refuses identity changed during token refresh",async()=>{
  const x=fixture({changeUid:true});await assert.rejects(x.fn("begin",{},"guest1"),/Guest session changed/);assert.equal(x.calls.length,0);
});
test("session restoration never signs out an active guest; upload failure is not shown as success",()=>{
  assert.doesNotThrow(()=>new Script(src.replace(/^import .*\n/gm,"")));
  assert.doesNotMatch(src,/tools\.signOut\(auth\)/);
  assert.match(src,/restoreEpoch !== sessionEpoch/);
  assert.match(src,/finalized\?\.ok \|\| !finalized\.rawFileId \|\| !finalized\.watermarkedFileId/);
  assert.match(app,/event\.detail\?\.message \|\| "Upload failed/);
  assert.doesNotMatch(app,/Moment sealed ·/);
});
