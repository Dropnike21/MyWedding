import {readFileSync} from "node:fs";
import {runInNewContext,Script} from "node:vm";
import assert from "node:assert/strict";
import test from "node:test";
const guest=readFileSync(new URL("../assets/guest-camera.js",import.meta.url),"utf8");
const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
const detect=guest.slice(guest.indexOf("function isInAppBrowser"),guest.indexOf("const browserHandoffRequired"));
const link=guest.slice(guest.indexOf("function invitationHandoffUrl"),guest.indexOf("function showBrowserHandoff"));
test("only known social webviews are blocked, not regular mobile browsers",()=>{
 const fn=runInNewContext(detect+"\nisInAppBrowser",{});
 for(const agent of ["[FBAN/MessengerForiOS;FBAV/500]","Android FB_IAB","Instagram 400","FB4A"])assert.equal(fn(agent),true);
 for(const agent of ["Chrome/135 Mobile Safari/537.36","iPhone Version/18 Mobile Safari/604.1","Firefox/135",""])assert.equal(fn(agent),false);
});
test("copy handoff uses same site with private code in fragment only",()=>{
 const fn=runInNewContext(link+"\ninvitationHandoffUrl",{URL,CODE_PATTERN:/^[A-HJ-NP-Z2-9]{8}$/});
 const current="https://example.test/MyWedding/?tracking=1#camera";
 assert.equal(fn("ABCDEFGH",current),"https://example.test/MyWedding/?camera=1#camera/ABCDEFGH");
 assert.equal(fn("invalid",current),"https://example.test/MyWedding/?camera=1#camera");
});
test("all camera access entry points are guarded without altering the upload pipeline",()=>{
 assert.doesNotThrow(()=>new Script(guest.replace(/^import .*\n/gm,"")));
 assert.match(guest,/function enterCameraMode\(data = \{\}\) \{\n  if \(showBrowserHandoff/);
 assert.match(guest,/if \(showBrowserHandoff\(code\)\) \{/);
 assert.match(guest,/if\(browserHandoffRequired\)\{\n    show\("Open this invitation/);
 assert.match(guest,/!browserHandoffRequired && secureGuestEnabled/);
 assert.match(html,/Just view invitation &amp; RSVP/);
 assert.match(html,/Copy invitation link/);
 assert.doesNotMatch(html,/id="camera-browser-menu"/);
 assert.match(guest,/history\.replaceState\(null,"",invitationHandoffUrl\(handoffCode\)\)/);
 assert.match(guest,/if\(landingDetailsLink\)landingDetailsLink.hidden=false/);
 assert.match(guest,/navigator\.clipboard\.writeText\(link\)/);
 assert.match(guest,/handoffInput\.select\(\)/);
});
