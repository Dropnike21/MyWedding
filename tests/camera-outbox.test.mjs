import {readFileSync} from "node:fs";
import {Script,runInNewContext} from "node:vm";
import test from "node:test";
import assert from "node:assert/strict";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const guest=read("assets/guest-camera.js"),app=read("assets/app.js"),backend=read("functions/index.js"),outbox=read("assets/camera-outbox.js"),html=read("index.html");
test("durable captures are written before waiting in the network queue",()=>{
 const body=guest.slice(guest.indexOf("function queueCapturedPhoto"),guest.indexOf("function show(message"));
 assert.ok(body.indexOf("putPendingPhoto(detail,scope)")<body.indexOf("photoUploadQueue=photoUploadQueue"));
 assert.match(body,/await saved/);assert.match(body,/listPendingPhotos\(scope\)/);
 assert.match(body,/scheduledCaptures\.has/);
 assert.match(outbox,/24\*60\*60\*1000/);assert.match(outbox,/MAX_TOTAL_BYTES/);
 assert.doesNotMatch(outbox,/uploadUrl|refreshToken|accessCode|pendingLinkCode/);
});
test("server derives stable upload identity and checks authenticated session and exact image sizes before resuming",()=>{
 const body=backend.slice(backend.indexOf("async function beginDurablePhotoUpload"),backend.indexOf("exports.beginGuestPhotoUpload"));
 assert.match(body,/createHash\("sha256"\)\.update\(uid\+":"\+captureId\)/);
 assert.match(body,/p\.sessionUid!==uid/);assert.match(body,/p\.invitationId!==session\.invitationId/);
 assert.match(body,/Number\(p\.revision\)!==session\.revision/);
 assert.match(body,/p\.rawBytes!==rawBytes/);assert.match(body,/p\.watermarkedBytes!==watermarkedBytes/);
 assert.match(body,/if\(existing\.exists\)/);
 assert.match(body,/if\(!window\.cameraOpen\)/);
 assert.match(body,/p\.rawUploadUrl/);
 assert.match(body,/preparationNonce/);
});
test("resumed transfer asks for existing receipt before uploading",async()=>{
 const code=guest.slice(guest.indexOf("async function recoverOrUpload"),guest.indexOf("async function uploadCapturedPhoto"));
 let uploads=0,queries=0;
 const begin={resuming:true,uploadId:"stable",raw:{uploadUrl:"test"}};
 const found=runInNewContext(code+"\nrecoverOrUpload",{
   callUploadFunction:async()=>{queries++;return {id:"already-saved"}},
   uploadWithReceipt:async()=>{uploads++;return{id:"new"}}
 });
 assert.equal((await found(begin,"raw",{},"guest")).id,"already-saved");
 assert.equal(uploads,0);assert.equal(queries,1);
 const missing=runInNewContext(code+"\nrecoverOrUpload",{
   callUploadFunction:async()=>{throw Object.assign(Error("missing"),{code:"functions/not-found"})},
   uploadWithReceipt:async(url,blob,id)=>{assert.equal(id,"stable");uploads++;return{id:"new"}}
 });
 assert.equal((await missing(begin,"raw",{},"guest")).id,"new");assert.equal(uploads,1);
});
test("local bytes are removed only after server confirmation; no guest security is bypassed",()=>{
 const body=guest.slice(guest.indexOf("async function uploadCapturedPhoto"),guest.indexOf("function queueCapturedPhoto"));
 assert.ok(body.indexOf("if (!finalized?.ok")<body.indexOf("await removePendingPhoto"));
 assert.match(body,/begin\.finalized/);
 assert.match(body,/!detail\.captureId && uploadId/);
 assert.match(app,/wedding:photo-resumed/);
 assert.match(guest,/addEventListener\("online",restorePhotoOutbox\)/);
 assert.match(html,/Copy private invitation link/);
 assert.match(guest,/navigator\.clipboard\.writeText\(url\.href\)/);
 assert.doesNotThrow(()=>new Script(backend));
 assert.doesNotThrow(()=>new Script(app));
 assert.doesNotThrow(()=>new Script(guest.replace(/^import .*\n/gm,"")));
});
