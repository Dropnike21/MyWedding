/* Shared entrance and pending-data feedback. No blocking splash screen,
   no synthetic progress, no mandatory delay, and no dependency on motion. */
(function(){
 "use strict";
 const motion=matchMedia("(prefers-reduced-motion: reduce)");
 const entries=new WeakMap(),pending=new Map();
 function enter(element){
  if(!element||motion.matches||!element.animate||element.hidden)return;
  entries.get(element)?.cancel();
  const animation=element.animate([{opacity:.72},{opacity:1}],{duration:280,easing:"ease-out"});
  entries.set(element,animation);
  animation.finished.catch(()=>{}).finally(()=>{if(entries.get(element)===animation)entries.delete(element);});
 }
 function begin(key,ids){
  if(pending.has(key))return;
  const elements=ids.map(id=>document.getElementById(id)).filter(Boolean);
  elements.forEach(el=>el.dataset.weddingLoading="true");
  // Stop decorative motion if a module/network request stalls. Existing
  // status text continues to report the actual pending/error state.
  const timer=setTimeout(()=>finish(key),20000);
  pending.set(key,{elements,timer});
 }
 function finish(key){
  const entry=pending.get(key);
  if(!entry)return;
  clearTimeout(entry.timer);pending.delete(key);
  entry.elements.forEach(el=>{delete el.dataset.weddingLoading;enter(el);});
 }
 function beginPublic(){begin("public",["wedding-big-day","countdown","wedding-venue-fact","booklet-cover-date"]);}
 function finishPublic(){finish("public");}
 function finishInvitation(){finish("invitation");}
 window.WeddingEntrance={enter,beginPublic,finishPublic,finishInvitation};
 if(document.body.classList.contains("invitation-booklet")){
  enter(document.getElementById("booklet-spread"));
  beginPublic();
  const code=location.hash.slice(1).toUpperCase().replace(/[^A-Z0-9]/g,"").slice(0,8);
  if(/^[A-HJ-NP-Z2-9]{8}$/.test(code))begin("invitation",["guest-details-status"]);
 }
})();
