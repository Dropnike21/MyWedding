/* Shared, local-only wedding music. No iframe, ad SDK or remote music service.
   Browsers may reject audible autoplay; the first trusted interaction retries.
   An explicit pause is remembered in this tab across home/booklet navigation. */
(function(){
 "use strict";
 const audio=document.getElementById("wedding-background-music");
 if(!audio)return;
 const buttons=[...document.querySelectorAll("[data-wedding-music-toggle]")];
 const booklet=document.body.classList.contains("invitation-booklet");
 const key="wedding:music-paused:v1";
 let optedOut=false,pending=false,epoch=0,active=false,failed=false;
 try{optedOut=sessionStorage.getItem(key)==="1";}catch{}
 function remember(value){optedOut=value;try{sessionStorage.setItem(key,value?"1":"0");}catch{}}
 function paint(){
  const playing=!audio.paused&&!audio.ended&&!failed;
  const on=playing||(pending&&!optedOut&&!failed);
  for(const button of buttons){
   button.setAttribute("aria-checked",String(on));
   button.classList.toggle("is-playing",on);
   button.title=failed?"Music could not load. Tap to retry.":on?"Turn music off":"Turn music on";
   const icon=button.querySelector("[data-music-icon]"),copy=button.querySelector("[data-music-label]");
   if(icon)icon.textContent="♪";
   if(copy)copy.textContent=(button.classList.contains("booklet-music-toggle")?"":"Music ")+(on?"On":"Off");
   if(button.classList.contains("wedding-music-floating"))button.hidden=!active;
  }
 }
 function stop(){
  epoch++;pending=false;audio.pause();paint();
 }
 function play(){
  if(!active||document.hidden||optedOut||pending||(!audio.paused&&!audio.ended)||failed)return;
  if(!audio.getAttribute("src"))audio.src=audio.dataset.audioSrc;
  audio.loop=true;audio.volume=.28;
  const attempt=++epoch;pending=true;paint();
  let promise;
  try{promise=audio.play();}catch(error){pending=false;if(error?.name!=="NotAllowedError"&&error?.name!=="AbortError")failed=true;paint();return;}
  Promise.resolve(promise).then(()=>{
   if(attempt!==epoch)return;
   pending=false;
   if(!active||document.hidden||optedOut)audio.pause();
   paint();
  },error=>{
   if(attempt!==epoch)return;
   pending=false;
   // Autoplay denial is expected; don't mark playback as successful.
   if(error?.name!=="NotAllowedError"&&error?.name!=="AbortError")failed=true;
   paint();
  });
 }
 function syncRoute(){
  const enabled=booklet||document.body.dataset.activeView==="home";
  if(enabled!==active){active=enabled;if(!active)stop();else play();}
  paint();
 }
 for(const button of buttons)button.addEventListener("click",()=>{
  if(!active)return;
  if(pending||!audio.paused){remember(true);stop();return;}
  remember(false);
  if(failed){failed=false;audio.removeAttribute("src");audio.load();}
  play();
 });
 // Listen in the bubbling phase, so the music button can explicitly pause
 // without the generic first-interaction handler immediately restarting it.
 function onGesture(event){
  if(!event.isTrusted||event.target.closest?.("[data-wedding-music-toggle]"))return;
  if(event.type==="keydown"&&(event.altKey||event.ctrlKey||event.metaKey||event.repeat))return;
  play();
 }
 document.addEventListener("click",onGesture);
 document.addEventListener("keydown",onGesture);
 document.addEventListener("wedding:view-change",syncRoute);
 document.addEventListener("visibilitychange",()=>{if(document.hidden)stop();else{syncRoute();play();}});
 window.addEventListener("pagehide",stop);
 window.addEventListener("pageshow",()=>{syncRoute();play();});
 for(const event of ["playing","pause","ended"])audio.addEventListener(event,paint);
 audio.addEventListener("error",()=>{failed=true;pending=false;paint();});
 syncRoute();
})();
