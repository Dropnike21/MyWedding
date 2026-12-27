import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";
import assert from "node:assert/strict";
import test from "node:test";
const source=readFileSync(new URL("../assets/invitation-return.js",import.meta.url),"utf8");
const key="wedding:invitation-return:v1";
function setup(storage=new Map(),now=1000,blocked=false){
 let target="",cancel=false;
 const window={};
 runInNewContext(source,{window,URL,Date:{now:()=>now},JSON,Number,sessionStorage:{
 getItem:k=>{if(blocked)throw Error("blocked");return storage.get(k);},
 setItem:(k,v)=>{if(blocked)throw Error("blocked");storage.set(k,v);},
 removeItem:k=>storage.delete(k)
 },location:{href:"https://example.test/MyWedding/index.html?camera=1#camera",assign:url=>target=url},
 CustomEvent:class{constructor(type,options){this.type=type;this.cancelable=options.cancelable;}},
 document:{dispatchEvent:()=>!cancel}});
 return {api:window.WeddingInvitationReturn,storage,target:()=>target,cancel:()=>{cancel=true;}};
}
test("verified link survives same-tab reload but not a new tab or expiry",()=>{
 const first=setup();first.api.remember("ABCDEFGH");
 const second=setup(first.storage);assert.equal(second.api.get(),"ABCDEFGH");
 assert.equal(setup().api.get(),"");
 assert.equal(setup(first.storage,1000+86400001).api.get(),"");
});
test("unverified new invitation replaces stale context without persisting new code",()=>{
 const s=setup();s.api.remember("ABCDEFGH");s.api.candidate("JKLMNPQR");
 assert.equal(s.api.get(),"JKLMNPQR");assert.equal(s.storage.has(key),false);
 s.api.remember("JKLMNPQR");s.api.clearIf("ABCDEFGH");assert.equal(s.api.get(),"JKLMNPQR");
 s.api.clearIf("JKLMNPQR");assert.equal(s.api.get(),"");
});
test("return URL never exposes a private code in the query; cancelled navigation does not leave",()=>{
 const s=setup();s.api.remember("ABCDEFGH");s.api.open();
 assert.equal(s.target(),"https://example.test/MyWedding/guest-details.html#ABCDEFGH");
 const blocked=setup();blocked.api.remember("ABCDEFGH");blocked.cancel();
 assert.equal(blocked.api.open(),false);assert.equal(blocked.target(),"");
 const empty=setup();empty.api.open();assert.equal(empty.target(),"https://example.test/MyWedding/guest-details.html");
 const unavailable=setup(new Map(),1000,true);unavailable.api.remember("ABCDEFGH");assert.equal(unavailable.api.get(),"ABCDEFGH");
});
