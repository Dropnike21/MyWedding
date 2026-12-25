import {readFileSync} from "node:fs";
import {Script,runInNewContext} from "node:vm";
import test from "node:test";
import assert from "node:assert/strict";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const guest=read("assets/guest-camera.js"),backend=read("functions/index.js");
const clientHelper=guest.slice(guest.indexOf("async function uploadWithReceipt("),guest.indexOf("async function callUploadFunction("));
const serverHelper=backend.slice(backend.indexOf("async function recoverDriveReceipt("),backend.indexOf("exports.confirmGuestPhotoVariant"));
const verifyHelper=backend.slice(backend.indexOf("async function verifiedDriveFile("),backend.indexOf("async function safeDeleteDriveFile("));
const expected={folderId:"rawfolder",uploadId:"a".repeat(24),invitationId:"invitation",sessionUid:"guest",variant:"raw",bytes:100};
const file={id:"file1",mimeType:"image/jpeg",size:"100",parents:["rawfolder"],appProperties:{uploadId:expected.uploadId,invitationId:"invitation",sessionUid:"guest",variant:"raw"}};
class HttpsError extends Error{constructor(code,message){super(message);this.code=code;}}
function lookup(files,record=file){const fn=runInNewContext(verifyHelper+serverHelper+"\nrecoverDriveReceipt",{HttpsError,setTimeout:fn=>fn()});return fn({files:{list:async()=>({data:{files}}),get:async()=>({data:record})}},expected)}
test("failed browser response recovers verified receipt without resending bytes",async()=>{
 let transfers=0,checks=0;
 const fn=runInNewContext(clientHelper+"\nuploadWithReceipt",{uploadBlobToDrive:async()=>{transfers++;throw Error("CORS");},callUploadFunction:async(name,data,uid)=>{checks++;assert.equal(name,"confirmGuestPhotoVariant");assert.equal(data.variant,"raw");assert.equal(uid,"guest");return {id:"file1"}}});
 assert.equal((await fn("url",{},expected.uploadId,"raw","guest")).id,"file1");assert.equal(transfers,1);assert.equal(checks,1);
});
test("successful browser response does not need a lookup",async()=>{
 const fn=runInNewContext(clientHelper+"\nuploadWithReceipt",{uploadBlobToDrive:async()=>({id:"file1"}),callUploadFunction:async()=>{throw Error("unexpected lookup")}});
 assert.equal((await fn("url",{},expected.uploadId,"raw","guest")).id,"file1");
});
test("receipt lookup verifies stored object and rejects missing, duplicate or incorrect files",async()=>{
 assert.equal((await lookup([{id:"file1"}])).id,"file1");
 await assert.rejects(lookup([]),/not yet confirmed/);
 await assert.rejects(lookup([{id:"file1"},{id:"file2"}]),/Multiple files/);
 await assert.rejects(lookup([{id:"file1"}],{...file,size:"99"}),/verification failed/);
 await assert.rejects(lookup([{id:"file1"}],{...file,appProperties:{...file.appProperties,sessionUid:"other"}}),/verification failed/);
});
test("receipt recovery remains guest-authenticated and never increments the quota itself",()=>{
 assert.doesNotThrow(()=>new Script(backend));
 assert.doesNotThrow(()=>new Script(guest.replace(/^import .*\n/gm,"")));
 const body=backend.slice(backend.indexOf("exports.confirmGuestPhotoVariant"),backend.indexOf("exports.finalizeGuestPhotoUpload"));
 assert.match(body,/requireGuest\(request\)/);assert.match(body,/pending\.sessionUid !== request\.auth\.uid/);assert.match(body,/activeGuestSession/);assert.doesNotMatch(body,/tx\.update|photosUsed:/);
 assert.match(backend,/Origin: "https:\/\/dropnike21\.github\.io"/);
 assert.match(guest,/uploadWithReceipt\(begin\.raw/);assert.match(guest,/uploadWithReceipt\(begin\.watermarked/);
});
