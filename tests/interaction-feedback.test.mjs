import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import test from "node:test";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const app=read("assets/app.js"),planner=read("assets/planner.js"),guest=read("assets/guest-details.js"),css=read("assets/guest-experience.css");
test("decorative motion stays on home and reduced motion skips ripples",()=>{
 const tilt=app.slice(app.indexOf("function setupTilt"),app.indexOf("function setupRipples"));
 assert.match(tilt,/#view-home .fact/);assert.doesNotMatch(tilt,/\.planner-card|\.camera-shell/);
 assert.match(tilt,/#view-home .button/);
 assert.match(app,/function setupRipples\(\) \{\s*if\(!motionOK\)return/);
 assert.match(css,/prefers-reduced-motion:reduce/);
});
test("save failures remain actionable and server confirmation controls success",()=>{
 const save=planner.slice(planner.indexOf("function save()"),planner.indexOf("function budgetIntelligence"));
 assert.ok(save.indexOf("plannerFirestore.queue(db)")<save.indexOf('setSyncState("FIREBASE SYNCED")'));
 assert.match(save,/setSyncState\("SYNC ERROR",true\)/);
 assert.match(save,/Keep this tab open and use Retry save/);
 assert.doesNotMatch(save,/alert\(/);
 assert.match(planner,/mode.dataset.syncState=state/);
});
test("RSVP submit remains disabled until server confirmation or failure",()=>{
 const body=guest.slice(guest.indexOf('form?.addEventListener("submit"'));
 assert.match(body,/if\(button.disabled\)return/);
 assert.ok(body.indexOf('button.disabled=true')<body.indexOf('await callGuestFunction("respondToInvitation")'));
 assert.ok(body.indexOf('await callGuestFunction("respondToInvitation")')<body.indexOf('rsvpStatus.dataset.feedback="saved"'));
 assert.match(body,/rsvpStatus.dataset.feedback="error"/);
 assert.match(body,/finally\{button.disabled=false/);
});
