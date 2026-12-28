import {validatePlan,validateDraftAssignments,seatPositions,isTable,CATALOG} from "./venue-model.js?v=7";
import {approvedSeating,seatLocationLabel} from "./venue-approved-summary.js?v=1";
const NS="http://www.w3.org/2000/svg";
const el=(tag,attrs={},value)=>{const node=document.createElementNS(NS,tag);for(const [k,v] of Object.entries(attrs))node.setAttribute(k,String(v));if(value!==undefined)node.textContent=value;return node;};
const html=(tag,value)=>{const node=document.createElement(tag);if(value!==undefined)node.textContent=value;return node;};
const count=v=>Math.max(0,Math.trunc(Number(v)||0));
export function tableAttendanceState(group){
 if(group.unavailable||group.declined)return "review";
 if(group.partyLevelOnly)return "party-level";
 if(!group.assigned)return "free";
 if(!group.confirmed)return "pending";
 if(group.checkedIn>group.confirmed)return "review";
 if(group.checkedIn===group.confirmed)return "arrived";
 return group.checkedIn>0?"partial":"expected";
}
const colors={review:"#ecc1b8","party-level":"#d8d8ef",free:"#edf1ed",pending:"#f3e8c7",arrived:"#b9ddc4",partial:"#f3d297",expected:"#dce5ee"};
const labels={review:"Review","party-level":"Party-level attendance",free:"No assigned seats",pending:"No confirmed attendance",arrived:"All confirmed arrived",partial:"Partially arrived",expected:"Awaiting arrivals"};
export function mountAttendanceMap(host,options){
 let snapshot,records,projection,plan,assignments,byId,occupants,groups,floorId="",selectedId="",highlightGuest="",zoom=1,busy=false;
 const style=document.querySelector("link[data-venue-editor]");
 if(!style){const link=document.createElement("link");link.rel="stylesheet";link.href=new URL("./venue-editor.css?v=10",import.meta.url).href;link.dataset.venueEditor="true";document.head.append(link);}
 host.innerHTML='<section class="venue-attendance"><div class="venue-attendance-head"><div><h3>Wedding-day seating map</h3><p data-map-revision></p></div><button type="button" data-map-refresh>Refresh attendance</button></div><p data-map-status role="status" aria-live="polite"></p><div data-map-totals class="venue-map-totals"></div><div class="venue-map-toolbar"><label>Floor<select data-map-floor></select></label><label>Find guest or family<input type="search" data-map-search placeholder="Enter a guest name"></label><button type="button" data-map-zoom="out" aria-label="Zoom out">−</button><button type="button" data-map-zoom="in" aria-label="Zoom in">+</button><button type="button" data-map-zoom="fit">Fit</button></div><div data-map-results class="venue-map-results"></div><div class="venue-map-workspace"><div class="venue-map-scroll"><svg data-map-canvas role="group" aria-label="Read-only approved seating map"></svg></div><aside data-map-details></aside></div><div data-map-legend class="venue-map-legend"></div><p>Table colors show aggregate attendance, not individual chair arrival. Outlined chairs are assigned; pale chairs are free. Split-party attendance is shown only in guest-party totals.</p></section>';
 const q=s=>host.querySelector(s),canvas=q("[data-map-canvas]"),status=q("[data-map-status]");
 const floor=()=>plan.floors.find(f=>f.id===floorId)||plan.floors[0];
 function load(data){
  const nextPlan=validatePlan(data.snapshot.plan),nextAssignments=validateDraftAssignments(nextPlan,data.snapshot.assignments),nextProjection=approvedSeating(data.snapshot,data.guests);
  snapshot=data.snapshot;records=data.guests.filter(g=>!g.archived&&!g.cleared);plan=nextPlan;assignments=nextAssignments;projection=nextProjection;
  byId=new Map(records.map(g=>[g.id,g]));occupants=new Map(assignments.map(a=>[a.seatId,a.guestId]));groups=new Map(projection.groups.map(g=>[g.id,g]));
  if(!plan.floors.some(f=>f.id===floorId))floorId=plan.floors[0].id;
  if(!floor().objects.some(o=>o.id===selectedId))selectedId="";
  if(!byId.has(highlightGuest))highlightGuest="";
 }
 function partyText(g){return g.name+" · "+count(g.checkedIn)+" checked in / "+(g.rsvp==="Yes"?Math.min(count(g.confirmed),count(g.seats)):0)+" confirmed (party)";}
 function button(label,action){const b=html("button",label);b.type="button";b.addEventListener("click",action);return b;}
 async function openGuest(id){
  if(busy||!byId.has(id)||!options.openGuest)return;
  busy=true;q("[data-map-refresh]").disabled=true;status.textContent="Opening the latest guest record…";
  try{await options.openGuest(id);}catch(error){status.textContent=error.message||"Guest record unavailable.";}
  finally{busy=false;if(host.isConnected)q("[data-map-refresh]").disabled=!options.refresh;}
 }
 function renderResults(){
  const box=q("[data-map-results]"),term=q("[data-map-search]").value.trim().toLowerCase();box.replaceChildren();if(!term)return;
  const found=records.filter(g=>String(g.name||"").toLowerCase().includes(term));
  if(!found.length){box.append(html("p","No matching guest parties."));return;}
  for(const g of found.slice(0,30)){
   const where=projection.locations.get(g.id)||[],row=html("div");row.append(html("strong",partyText(g)),html("small",seatLocationLabel(projection,g.id)));
   for(const loc of where){const show=button("Show "+loc.floorName+" / "+loc.objectName,()=>{highlightGuest=g.id;floorId=loc.floorId;selectedId=loc.objectId;zoom=1;render();});show.dataset.mapLocation=loc.objectId;show.dataset.mapLocationFloor=loc.floorId;row.append(show); }
   row.append(button("Open check-in record",()=>openGuest(g.id)));box.append(row);
  }
  if(found.length>30)box.append(html("p","Showing 30 results. Refine the search."));
 }
 function renderDetails(){
  const box=q("[data-map-details]"),o=floor().objects.find(o=>o.id===selectedId),g=groups.get(selectedId);box.replaceChildren();
  if(!o||!g){box.append(html("h4","Select a table or seating object"),html("p","See the assigned parties, seat numbers and attendance totals."));return;}
  box.append(html("h4",o.label),html("p",g.assigned+" assigned / "+g.capacity+" seats · "+g.free+" free"),html("p",labels[tableAttendanceState(g)]));
  if(g.confirmed!==null)box.append(html("p",g.checkedIn+" checked in / "+g.confirmed+" confirmed"));
  const parties=new Map();
  for(const s of o.seats){const id=occupants.get(s.id);if(!id)continue;if(!parties.has(id))parties.set(id,[]);parties.get(id).push(s.number);}
  for(const [id,seats] of parties){const person=byId.get(id),row=html("div");row.className="venue-map-party";row.append(html("strong",person?partyText(person):"Unavailable guest"),html("small","Seats "+seats.join(", ")+(person?" · "+(person.rsvp||"Pending"):" · Review assignment")));if(person){if((projection.locations.get(id)||[]).length>1)row.append(html("small","Party seated at multiple locations"));row.append(button("Open check-in record",()=>openGuest(id)));}box.append(row);}
  if(!parties.size)box.append(html("p","No parties assigned."));
 }
 function draw(){
  const f=floor(),w=f.width+1.4,h=f.height+1.4;canvas.setAttribute("viewBox",[-.7,-.7,w,h].join(" "));canvas.style.width=(zoom*100)+"%";canvas.style.aspectRatio=w+" / "+h;canvas.replaceChildren();
  canvas.append(el("rect",{x:0,y:0,width:f.width,height:f.height,fill:"#fffdf8",stroke:"#61786e","stroke-width":.035}));
  const hits=new Set((projection.locations.get(highlightGuest)||[]).map(l=>l.objectId));
  for(const o of f.objects){
   const g=groups.get(o.id),state=g?tableAttendanceState(g):"",chosen=o.id===selectedId||hits.has(o.id),stroke=chosen?"#205d9d":"#6b8177",fill=g?colors[state]:"#d8e1dc";
   const node=el("g",{transform:"translate("+o.x+" "+o.y+") rotate("+o.angle+")","data-map-object":o.id});
   if(g){node.setAttribute("tabindex","0");node.setAttribute("role","button");node.setAttribute("aria-label",o.label+", "+g.assigned+" assigned, "+g.free+" free, "+labels[state]);node.dataset.attendanceState=state;const select=()=>{selectedId=o.id;highlightGuest="";draw();renderDetails();};node.addEventListener("click",select);node.addEventListener("keydown",e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();select();canvas.querySelector('[data-map-object="'+CSS.escape(o.id)+'"]')?.focus();}});}
   const attrs={fill,stroke,"stroke-width":chosen?.065:.028};
   node.append(["round","oval"].includes(o.type)?el("ellipse",{rx:o.w/2,ry:o.h/2,...attrs}):el("rect",{x:-o.w/2,y:-o.h/2,width:o.w,height:o.h,...attrs}));
   if(isTable(o.type))for(const s of seatPositions(o)){
    const id=occupants.get(s.id),seat=el("g",{transform:"translate("+s.x+" "+s.y+") rotate("+s.angle+")","data-map-seat":s.id,"data-assigned":String(Boolean(id))});
    seat.append(el("rect",{x:-o.chairWidth/2,y:-o.chairDepth/2,width:o.chairWidth,height:o.chairDepth,rx:.05,fill:id?"#c5d2c9":"#fffdf8",stroke:id&&id===highlightGuest?"#205d9d":"#647d74","stroke-width":id?.04:.02}),el("text",{x:0,y:.045,"font-size":.14,"text-anchor":"middle",fill:"#344b42"},s.number));node.append(seat);
   }
   if(g||!["wall","window","door","column"].includes(o.type))node.append(el("text",{x:0,y:.035,"font-size":Math.max(.08,Math.min(.24,o.h*.32,o.w/Math.max(4,o.label.length)*1.4)),"text-anchor":"middle",fill:"#344b42","pointer-events":"none"},o.label));
   canvas.append(node);
  }
 }
 function render(){
  q("[data-map-revision]").textContent="Approved revision "+snapshot.revision+" · Read-only furniture layout";
  q("[data-map-totals]").textContent=projection.checkedIn+" / "+projection.confirmed+" checked in · "+(projection.capacity-projection.assigned)+" free seats · "+projection.unassigned+" confirmed seats unassigned";
  const picker=q("[data-map-floor]");picker.replaceChildren(...plan.floors.map(f=>{const o=html("option",f.name);o.value=f.id;return o;}));picker.value=floor().id;
  q("[data-map-refresh]").disabled=busy||!options.refresh;draw();renderDetails();renderResults();
 }
 q("[data-map-floor]").addEventListener("change",e=>{floorId=e.target.value;selectedId="";highlightGuest="";zoom=1;render();});
 q("[data-map-search]").addEventListener("input",renderResults);
 q("[data-map-search]").addEventListener("change",renderResults);
 host.querySelectorAll("[data-map-zoom]").forEach(b=>b.addEventListener("click",()=>{zoom=b.dataset.mapZoom==="fit"?1:Math.max(1,Math.min(4,zoom*(b.dataset.mapZoom==="in"?1.3:1/1.3)));draw();}));
 q("[data-map-refresh]").addEventListener("click",async()=>{
  if(busy||!options.refresh)return;busy=true;q("[data-map-refresh]").disabled=true;status.textContent="Refreshing approved layout and guest attendance…";
  try{const data=await options.refresh();if(!host.isConnected)return;load(data);status.textContent="Server data refreshed at "+new Date().toLocaleTimeString("en-PH",{timeZone:"Asia/Manila"});}
  catch(error){status.textContent="Refresh failed. Showing the last loaded snapshot, not current data. "+(error.message||"");}
  finally{busy=false;if(host.isConnected)render();}
 });
 for(const [key,label] of Object.entries(labels)){const item=html("span",label),dot=html("i");dot.style.background=colors[key];item.prepend(dot);q("[data-map-legend]").append(item);}
 load({snapshot:options.snapshot,guests:options.guests});status.textContent="Loaded organizer-session attendance. Refresh for current server data.";render();return {getRevision:()=>snapshot.revision};
}
