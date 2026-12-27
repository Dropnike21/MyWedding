// Same-tab return navigation only. Never put a private invitation code in
// a query, localStorage, logs, or a public Home URL.
(() => {
 "use strict";
 const key="wedding:invitation-return:v1",pattern=/^[A-HJ-NP-Z2-9]{8}$/;
 const ttl=24*60*60*1000;
 let current="",expiresAt=0;
 try{
   const record=JSON.parse(sessionStorage.getItem(key)||"null");
   if(pattern.test(record?.code||"")&&Number.isFinite(record.expiresAt)&&record.expiresAt>Date.now()){
     current=record.code;expiresAt=record.expiresAt;
   }else sessionStorage.removeItem(key);
 }catch{}
 function clear(){
   current="";expiresAt=0;
   try{sessionStorage.removeItem(key);}catch{}
 }
 function get(){if(expiresAt&&expiresAt<=Date.now())clear();return current;}
 function candidate(code){
   if(!pattern.test(code||""))return;
   if(get()!==code){clear();current=code;expiresAt=Date.now()+ttl;}
 }
 function remember(code){
   if(!pattern.test(code||""))return;
   current=code;expiresAt=Date.now()+ttl;
   try{sessionStorage.setItem(key,JSON.stringify({code,expiresAt}));}catch{}
 }
 function clearIf(code){if(get()===code)clear();}
 function open(){
   if(!document.dispatchEvent(new CustomEvent("wedding:invitation-return-request",{cancelable:true})))return false;
   const url=new URL("./guest-details.html",location.href);
   const code=get();
   if(pattern.test(code))url.hash=code;
   location.assign(url.href);
   return true;
 }
 window.WeddingInvitationReturn=Object.freeze({get,candidate,remember,clearIf,open});
})();
