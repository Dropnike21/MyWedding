import {readFileSync} from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const media=read("assets/wedding-media.js"),html=read("index.html"),guide=read("guest-details.html"),rules=read("firestore.rules"),planner=read("assets/planner.js"),app=read("assets/app.js");
const source=media.slice(media.indexOf("export const MEDIA_SLOTS"),media.indexOf("const database=")).replaceAll("export ","");
const {MEDIA_SLOTS,HOME_SLOTS,GUIDE_SLOTS,validSource,paletteColors,normalizeMedia}=new Function(source+"\nreturn {MEDIA_SLOTS,HOME_SLOTS,GUIDE_SLOTS,validSource,paletteColors,normalizeMedia};")();
test("all visual slots have live guest-facing placements and local image fallback",()=>{
 for(const slot of HOME_SLOTS)assert.ok(html.includes('data-media-slot="'+slot+'"'),slot);
 for(const slot of GUIDE_SLOTS)assert.ok(guide.includes('data-media-slot="'+slot+'"'),slot);
 assert.equal(normalizeMedia("heroDesktop",{}).src,"assets/photos/hero-desktop.webp");
 assert.equal(normalizeMedia("attire1",{}).src,"");
 assert.equal(normalizeMedia("unexpected",{}),null);
 for(const slot of Object.keys(MEDIA_SLOTS))assert.ok(rules.includes('"'+slot+'"'));
});
test("media source allowlist excludes remote trackers, scripts, SVG and oversized uploads",()=>{
 assert.ok(validSource("assets/photos/hero-mobile.webp"));
 assert.ok(validSource("data:image/jpeg;base64,/9j/AA=="));
 for(const src of ["https://example.com/a.jpg","javascript:alert(1)","data:image/svg+xml;base64,AAAA","../private.jpg","data:image/jpeg;base64,"+"A".repeat(180001)])assert.equal(validSource(src),false);
});
test("palette accepts only up to eight validated HEX colors and no assumed dress code",()=>{
 assert.deepEqual(paletteColors("#aabbcc, #001122"),["#AABBCC","#001122"]);
 assert.deepEqual(normalizeMedia("palette",{}).colors,[]);
 assert.throws(()=>paletteColors("red, #123456"));
 assert.throws(()=>paletteColors(Array(9).fill("#123456").join(",")));
 assert.deepEqual(normalizeMedia("palette",{colors:"url(evil)"}).colors,[]);
});
test("only authenticated owners publish bounded public media documents",()=>{
 const section=rules.slice(rules.indexOf("match /publicWeddingMedia/"),rules.indexOf("match /publicWeddingDetails/current"));
 assert.match(section,/allow get: if validSlot\(\)/);
 assert.match(section,/allow list: if false/);
 assert.match(section,/allow create, update: if isOwner\(\) && validSlot\(\)/);
 assert.match(section,/src.size\(\) <= 180000/);
 assert.match(section,/keys\(\).hasOnly\(\["src", "caption", "colors", "updatedAt"\]\)/);
 assert.match(planner,/mountMediaEditor\(panel,ALL_MEDIA_SLOTS\)/);
 assert.match(planner,/function renderWebsiteImages\(/);
});
test("public navigation hides project blueprint and planner until organizer access",()=>{
 assert.match(html,/data-view="planner" hidden/);assert.match(html,/data-view="system" hidden/);
 assert.doesNotMatch(html,/data-go="planner"|data-go="system"/);
 assert.match(app,/organizerAuthorized!=="true"/);
 assert.match(planner,/authorized:true/);assert.match(planner,/authorized:false/);
 assert.match(guide,/id="guest-details-camera-link" hidden/);
});

test("placement-first image manager checks exact reused sources and delays routine loaders",()=>{
 assert.match(media,/MEDIA_GROUPS/);assert.match(media,/data-editor-slot/);
 assert.match(media,/value\.src===src/);
 assert.match(media,/await Promise\.all\(ALL_MEDIA_SLOTS\.map/);
 assert.match(media,/await setDoc\(reference\(db,slot\)/);
 assert.match(media,/records\.set\(slot,normalizeMedia\(slot/);
 assert.match(app,/blocking: options\.blocking === true/);
 assert.match(app,/blocking: false,\s*delay: 300/);
});

test("Website images is a dedicated owner section rather than an eager Event Setup read",()=>{
 assert.match(html,/data-planner-view="visuals"/);
 assert.match(html,/<option value="visuals">Website images/);
 const settings=planner.slice(planner.indexOf("function renderSettings"),planner.indexOf("function renderGuestGuide"));
 assert.doesNotMatch(settings,/mountMediaEditor/);
 assert.match(settings,/data-jump="visuals"/);
 const body=planner.slice(planner.indexOf("function canOpenPlannerView"),planner.indexOf("function renderOverview"));
 const fn=new Function(body+"\nreturn {canOpenPlannerView,studioShortcuts};")();
 assert.equal(fn.canOpenPlannerView("visuals","owner"),true);
 for(const role of ["finance","coordinator"]){assert.equal(fn.canOpenPlannerView("visuals",role),false);assert.ok(!fn.studioShortcuts(role).some(x=>x[0]==="visuals"));}
});
test("archive load updates only its own panel and rejects stale responses",()=>{
 const body=planner.slice(planner.indexOf("function renderPhotoArchive"),planner.indexOf("// Reports are generated"));
 assert.match(body,/bindInvitationManager\(\);\s*loadPhotoArchive/);
 assert.match(body,/request===archiveLoadSequence&&panel\.isConnected/);
 assert.match(body,/if\(!current\(\)\)return/);
 const loader=body.slice(body.indexOf("async function loadPhotoArchive"));
 assert.doesNotMatch(loader,/root\.innerHTML|invitationManagerCard\(\)|bindInvitationManager\(\)/);
 assert.match(loader,/panel\.innerHTML/);
});

test("invitation refresh retains current planner RSVP values with separate archive loading",()=>{
 const body=planner.slice(planner.indexOf("function bindInvitationManager"),planner.indexOf("function renderPhotoArchive"));
 assert.match(body,/\[freshGuests,result\]=await Promise\.all/);
 assert.match(body,/plannerFirestore\.refreshGuests\(\)/);
 assert.ok(body.indexOf("if(!panel.isConnected")<body.indexOf("db.guests=freshGuests"));
 assert.match(body,/manager\.querySelector\("#invitation-guest-select"\)/);
});
