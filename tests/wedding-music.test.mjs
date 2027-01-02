import {readFileSync} from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const app=read("assets/app.js"),home=read("index.html"),booklet=read("guest-details.html"),music=read("assets/wedding-music.js");
test("both guest entry pages use a local looping audio source, never a video embed",()=>{
 for(const html of [home,booklet]){
  assert.match(html,/<audio id="wedding-background-music" preload="none" loop data-audio-src="\.\/assets\/music\/wedding-instrumental\.wav"/);
  assert.match(html,/wedding-music\.js/);assert.match(html,/data-wedding-music-toggle/);
 }
 assert.doesNotMatch(app,/youtube-nocookie|setupHomeMusic/);
 assert.doesNotMatch(music,/https?:\/\//);
 const audio=readFileSync(new URL("../assets/music/wedding-instrumental.wav",import.meta.url));
 assert.equal(audio.toString("ascii",0,4),"RIFF");assert.equal(audio.toString("ascii",8,12),"WAVE");
 assert.equal(audio.readUInt32LE(4),audio.length-8);
 assert.equal(audio.readUInt32LE(40),audio.length-44);
 assert.ok(audio.length<800000);
});
test("music respects browser permission, explicit pause and non-guest routes",()=>{
 assert.match(music,/booklet\|\|document\.body\.dataset\.activeView==="home"/);
 assert.match(music,/audio\.volume=\.28/);
 assert.match(music,/audio\.play\(\)/);
 assert.match(music,/NotAllowedError/);
 assert.match(music,/event\.isTrusted/);
 assert.match(music,/remember\(true\);stop\(\)/);
 assert.match(music,/document\.hidden\)stop\(\)/);
 assert.match(music,/sessionStorage\.getItem\(key\)/);
});

test("music is a two-state switch without an expanded player",()=>{
 for(const html of [home,booklet])assert.match(html,/data-wedding-music-toggle[^>]*role="switch"[^>]*aria-checked="false"/);
 assert.doesNotMatch(home,/id="home-music-player"|id="home-music-card"/);
 assert.match(music,/setAttribute\("aria-checked",String\(on\)\)/);
 assert.doesNotMatch(music,/Cancel music|Pause music|Play music/);
});
