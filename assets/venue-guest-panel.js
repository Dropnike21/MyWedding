import {guestSeatLocations,replaceGuestObjectSeats,validateDraftAssignments,validatePlan} from "./venue-model.js?v=7";
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
export function mountGuestSeatPanel(host,options){
 const guest=options.guest,guests=options.guests;
 let approvedText=options.approvedUnavailable?"Approved seating is unavailable; legacy seating remains visible.":"No approved venue layout yet.";
 if(options.approved){try{const p=validatePlan(options.approved.plan),a=validateDraftAssignments(p,options.approved.assignments);approvedText="Approved revision "+options.approved.revision+" · "+(guestSeatLocations(p,a,guest.id).map(x=>x.floorName+" / "+x.objectName+" · Seats "+x.seats.join(", ")).join(" | ")||"No approved seats assigned.");}catch{approvedText="Approved seating could not be validated.";}}
 if(!document.querySelector("link[data-venue-editor]")){const link=document.createElement("link");link.rel="stylesheet";link.href=new URL("./venue-editor.css?v=11",import.meta.url).href;link.dataset.venueEditor="true";document.head.append(link);}
 if(!options.plan){host.innerHTML='<section class="venue-guest-panel"><h4>Approved venue seating</h4><p>'+esc(approvedText)+'</p><p>No working layout yet. Create tables and chairs in Venue &amp; seating.</p></section>';return;}
 const plan=validatePlan(options.plan);
 let assignments=validateDraftAssignments(plan,options.assignments||[]),floorId=plan.floors[0].id,objectId="",saving=false;
 const locations=guestSeatLocations(plan,assignments,guest.id);
 if(locations.length){floorId=locations[0].floorId;objectId=locations[0].objectId;}
 host.innerHTML='<section class="venue-guest-panel"><h4>Approved venue seating</h4><p data-approved-locations>'+esc(approvedText)+'</p><hr><h4>Venue seating · working draft</h4><p>Changes here and in Venue &amp; seating use the same draft. The legacy table field is unchanged pending reporting cutover.</p><p data-locations></p><div class="venue-guest-selectors"><label>Floor<select data-floor></select></label><label>Table or seating object<select data-object></select></label></div><div data-choices></div><button type="button" data-apply>Apply draft seats</button> <button type="button" data-save>Save shared draft</button><p data-feedback role="status" aria-live="polite"></p></section>';
 const q=s=>host.querySelector(s),feedback=q("[data-feedback]");
 const floor=()=>plan.floors.find(f=>f.id===floorId),object=()=>floor()?.objects.find(o=>o.id===objectId);
 function paint(){
  q("[data-locations]").textContent=guestSeatLocations(plan,assignments,guest.id).map(x=>x.floorName+" / "+x.objectName+" · "+x.seats.join(", ")).join(" | ")||"No draft seats assigned.";
  q("[data-floor]").innerHTML=plan.floors.map(f=>'<option value="'+esc(f.id)+'" '+(f.id===floorId?"selected":"")+'>'+esc(f.name)+'</option>').join("");
  const objects=floor()?.objects.filter(o=>o.seats.length)||[];
  if(!objects.some(o=>o.id===objectId))objectId=objects[0]?.id||"";
  q("[data-object]").innerHTML=objects.map(o=>'<option value="'+esc(o.id)+'" '+(o.id===objectId?"selected":"")+'>'+esc(o.label)+' · '+o.seats.length+' seats</option>').join("");
  q("[data-choices]").innerHTML=object()?.seats.map(s=>{const a=assignments.find(a=>a.seatId===s.id),own=a?.guestId===guest.id;return '<label class="venue-guest-seat"><input type="checkbox" value="'+esc(s.id)+'" '+(own?"checked":"")+' '+(a&&!own?"disabled":"")+'> Seat '+s.number+' · '+(own?"This party":a?"Occupied":"Free")+'</label>';}).join("")||"<p>No seats on this floor. Add tables or chairs in Venue &amp; seating.</p>";
  q("[data-apply]").disabled=!object()||saving||guest.archived;
  q("[data-save]").disabled=saving||typeof options.save!=="function"||!options.isDirty();
  q("[data-floor]").disabled=saving;q("[data-object]").disabled=saving;
  if(saving)q("[data-choices]").querySelectorAll("input").forEach(el=>el.disabled=true);
 }
 q("[data-floor]").addEventListener("change",e=>{floorId=e.target.value;objectId="";paint();});
 q("[data-object]").addEventListener("change",e=>{objectId=e.target.value;paint();});
 q("[data-apply]").addEventListener("click",()=>{
  try{const next=replaceGuestObjectSeats(plan,assignments,guests,guest.id,objectId,[...q("[data-choices]").querySelectorAll("input:checked")].map(e=>e.value));options.onChange(next);assignments=next;paint();feedback.textContent="Draft seats updated. Save shared draft to retain changes across devices.";}
  catch(e){feedback.textContent=e.message;}
 });
 q("[data-save]").addEventListener("click",async()=>{
  if(saving)return;saving=true;paint();
  try{await options.save();feedback.textContent="Shared draft saved.";}catch(e){feedback.textContent=e.message;}
  finally{saving=false;paint();}
 });
 paint();
}
