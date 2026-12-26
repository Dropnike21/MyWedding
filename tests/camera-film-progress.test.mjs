import {readFileSync} from "node:fs";
import {Script,runInNewContext} from "node:vm";
import test from "node:test";
import assert from "node:assert/strict";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const app=read("assets/camera-controls.js").replace(/export \{resetCamera\};/,""),guest=read("assets/guest-camera.js"),css=read("assets/camera-portrait.css"),html=read("index.html");
test("camera progress is emitted per frame without a saving overlay",()=>{
 const body=guest.slice(guest.indexOf("async function uploadCapturedPhoto"),guest.indexOf("function queueCapturedPhoto"));
 assert.doesNotMatch(body,/WeddingUI/);
 for(const n of [8,25,55,85])assert.match(body,new RegExp("progress\\("+n+","));
 assert.match(body,/filmScope:detail\.filmScope/);
 assert.match(body,/!\(rawFileId && watermarkedFileId\)/);
 assert.match(css,/clip-path:inset\(0 0 var\(--film-reveal\) 0\)/);
 assert.match(css,/content:"×"/);
});
test("refresh restores only scoped preview records, never treats pending as confirmed",()=>{
 const part=app.slice(app.indexOf("  const FILM_PREVIEW_KEY"),app.indexOf("  function paintFilmFrame"));
 const sample={scope:"verified-scope",records:[
 {sequence:1,number:1,state:"saved",url:"data:image/jpeg;base64,AA",orientation:"portrait"},
 {sequence:2,number:2,state:"pending",url:"data:image/jpeg;base64,AA",orientation:"portrait"},
 {sequence:3,number:3,state:"failed",url:"data:image/jpeg;base64,AA",orientation:"portrait"}]};
 const f=runInNewContext(part+"\nrestoreFilmPreviews",{sessionStorage:{getItem:()=>JSON.stringify(sample)}});
 assert.equal(f("another-scope",1).length,0);
 assert.equal(f("verified-scope",1)[0].state,"saved");
 assert.equal(f("verified-scope",1)[1].state,"interrupted");
 assert.equal(f("verified-scope",1)[2].state,"failed");
 assert.equal(f("verified-scope",0)[0].state,"interrupted");
});
test("shutter remains available while queued uploads save and guest polling is guarded",()=>{
 assert.doesNotThrow(()=>new Script(app));assert.doesNotThrow(()=>new Script(guest.replace(/^import .*\n/gm,"")));
 const capture=app.slice(app.indexOf("  async function capturePhoto()"),app.indexOf("  camera.start?.addEventListener"));
 assert.doesNotMatch(capture,/await animateCaptureToFilm/);
 assert.match(capture,/camera\.capturing=false/);
 assert.match(guest,/guestPollBusy \|\| queuedPhotoCount/);
 assert.match(guest,/cameraAccess!==pollSession/);
 assert.match(html,/media1/);
});
