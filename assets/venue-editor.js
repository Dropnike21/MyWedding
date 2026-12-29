import {CATALOG,isTable,newId,clone,createPlan,createFloor,createObject,configureObject,duplicateObject,seatPositions,seatWarnings,validatePlan,inventory,snap,validateDraftAssignments,draftAssign,draftSeatingSummary,availableSeats,previewLegacySeating,wallFromPoints,segmentMeasure,createPreset,instantiatePreset,moveObjectToFloor,resizeFromHandle,rotateFromHandle,alignObjects,layoutWarnings,validateReference,validateReferenceBudget,fitReference,referenceHeight,calibrateReference} from "./venue-model.js?v=7";
import {prepareReferenceImage} from "./venue-reference.js?v=1";
import {mountVenueExports} from "./venue-export-panel.js?v=3";
const NS="http://www.w3.org/2000/svg";
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
function svg(tag,attrs={},text){
 const e=document.createElementNS(NS,tag);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,String(v));if(text!==undefined)e.textContent=text;return e;
}
const palettes={"Tables":"#e9d8bd","Seating":"#d8e6df","Architecture":"#aeb9b5","Ceremony & reception":"#e7d5e4","Guest services":"#d8e4ed","Decorations":"#e3e8cf"};
export function mountVenueEditor(host,options={}){
 let plan=options.initialPlan?validatePlan(options.initialPlan):createPlan(),floorId=plan.floors[0].id,selectedId="",past=[],future=[],zoom=1,pan={x:0,y:0},drag=null,mode="select",snapEnabled=true;
 let assignments=validateDraftAssignments(plan,options.assignments||[]),partyId="",seatId="",seatingMode=false,guestSearch="";
 const guests=Array.isArray(options.guests)?options.guests:[],legacyTables=Array.isArray(options.legacyTables)?options.legacyTables:[];
 let migrationPreview=null,segmentStart=null,segmentEnd=null,measurement=null,multi=false,groupIds=new Set(),showWarnings=false,warningIds=new Set(),calibrationMeters=0,referenceBusy=false;
 const style=document.createElement("link");style.rel="stylesheet";style.href=new URL("./venue-editor.css?v=11",import.meta.url).href;
 if(!document.querySelector('link[data-venue-editor]')){style.dataset.venueEditor="true";document.head.append(style);}
 host.innerHTML='<section class="venue-editor"><div class="venue-note"><strong>Working venue draft</strong> · Check the actual venue dimensions. Saving this draft does not alter live guest or table records.</div><div class="venue-toolbar"><div class="venue-tool-group"><span class="venue-tool-title">Workspace</span><label>Floor <select data-floor aria-label="Floor"></select></label><button data-action="add-floor">+ Floor</button><button data-action="focus-workspace" aria-pressed="false">Focus canvas</button></div><div class="venue-tool-group"><span class="venue-tool-title">Edit</span><button data-action="undo" title="Ctrl or Cmd + Z">Undo</button><button data-action="redo" title="Ctrl or Cmd + Shift + Z">Redo</button><button data-action="pan" aria-pressed="false">Pan</button><button data-action="multi" aria-pressed="false">Multi-select</button><button data-action="snap" aria-pressed="true">Grid snap</button></div><div class="venue-tool-group"><span class="venue-tool-title">View</span><button data-action="zoom-out" aria-label="Zoom out">−</button><span data-zoom>100%</span><button data-action="zoom-in" aria-label="Zoom in">+</button><button data-action="fit">Fit</button><button data-action="toggle-library" aria-pressed="true">Objects</button><button data-action="toggle-properties" aria-pressed="true">Properties</button></div><div class="venue-tool-group"><span class="venue-tool-title">Design &amp; seating</span><button data-action="wall-tool" aria-pressed="false">Draw wall</button><button data-action="measure-tool" aria-pressed="false">Measure</button><button data-action="reference-panel" aria-expanded="false">Blueprint image</button><button data-action="seating" aria-pressed="false">Assign seats</button><button data-action="warnings" aria-pressed="false">Check layout</button></div><div class="venue-tool-group"><span class="venue-tool-title">Drafts &amp; sharing</span><button data-action="save" hidden>Save draft</button><button data-action="reload" hidden>Reload saved draft</button><button data-action="alternatives-panel" aria-expanded="false">Layout alternatives</button><button data-action="export-panel" aria-expanded="false">Print &amp; export</button><button data-action="export">Export draft</button><button data-action="import">Import draft</button></div><input data-import type="file" accept=".json,application/json" hidden></div><div class="venue-workspace"><aside class="venue-library"><h3>Wedding objects</h3><p>Select an item to place it on the plan.</p><input data-library-search type="search" aria-label="Find wedding objects" placeholder="Find furniture or objects"><div data-library></div><details open><summary>My furniture presets</summary><div data-presets class="venue-object-grid"></div></details></aside><div class="venue-canvas-area"><div class="venue-canvas-heading"><strong data-floor-label></strong><span data-summary></span></div><svg data-canvas tabindex="0" viewBox="0 0 16 11" role="img" aria-label="Editable venue floor plan"></svg><div class="venue-canvas-footer"><span>1 grid square = 1 m · snap 0.1 m</span><span data-tool-hint>Drag to move · Pan mode to navigate</span></div><p data-status role="status" aria-live="polite"></p><p data-save-status role="status" aria-live="polite"></p><div data-layout-warnings hidden></div></div><aside class="venue-properties"><h3>Properties</h3><div data-properties></div></aside></div><div data-venue-export-host hidden></div><section class="venue-reference-panel venue-alternatives" data-alternatives-panel hidden><h3>Named layout alternatives</h3><p>Save copies of your working layout, including private seat assignments. Restoring a copy changes the working draft only. It does not publish official seating.</p><div class="venue-alternative-fields"><label>Layout slot<select data-alternative-slot aria-label="Layout slot"></select></label><label>Layout name<input data-alternative-name maxlength="80" placeholder="e.g. Reception — round tables"></label></div><div class="venue-reference-actions"><button data-action="alternative-refresh">Refresh list</button><button data-action="alternative-save">Save working as alternative</button><button data-action="alternative-restore">Restore to working draft</button></div><p data-alternative-status role="status" aria-live="polite"></p></section><section class="venue-reference-panel" data-reference-panel hidden><div class="venue-reference-heading"><div><h3>Blueprint tracing reference</h3><p>Each floor can have a separate PNG or JPEG reference. Trace over it after setting the correct scale.</p></div><button data-action="reference-import">Choose image</button><input type="file" data-reference-file accept="image/png,image/jpeg" hidden></div><div data-reference-controls></div><p data-reference-status role="status" aria-live="polite"></p></section><section class="venue-seating" data-seating-panel hidden><div class="venue-seating-head"><h3>Draft guest seating</h3><p>Choose a guest party, then a table or chair. Official guest records are unchanged.</p><strong data-seating-summary></strong></div><div class="venue-seating-grid"><div><label>Find a guest<input data-guest-search type="search" placeholder="Search guest name"></label><label>Guest party<select data-party></select></label><p data-party-info></p></div><div data-seat-controls></div></div><p class="venue-seat-legend">Green: confirmed · Amber: pending/maybe · Gray-green: free · Red: declined or unavailable</p></section><details class="venue-inventory" data-migration><summary>Review existing table assignments</summary><p>Match legacy table names to venue tables. Review suggested allocations before applying them to this draft. Official guest records are not changed.</p><button data-action="migration-preview">Preview migration</button> <button data-action="migration-apply" disabled>Apply suggested seats</button><div data-migration-results></div></details><details class="venue-inventory"><summary>Furniture inventory</summary><div data-inventory></div></details></section>';
 const root=host.querySelector(".venue-editor"),q=s=>root.querySelector(s),canvas=q("[data-canvas]"),props=q("[data-properties]"),status=q("[data-status]");
 const floor=()=>plan.floors.find(f=>f.id===floorId)||plan.floors[0];
 const selected=()=>floor().objects.find(o=>o.id===selectedId);
 const snapshot=()=>({plan:clone(plan),assignments:clone(assignments),floorId,selectedId,groupIds:[...groupIds]});
 function message(text){status.textContent=text;}
 const saveButton=q('[data-action="save"]'),saveStatus=q("[data-save-status]");
 let dirty=Boolean(options.dirty),saving=false,editRevision=0;
 const exportsPanel=mountVenueExports(q("[data-venue-export-host]"),{getSource:()=>({plan,floorId})});
 let alternativeRows=[],alternativeReady=false,alternativeBusy=false;
 const alternativeSlots=Array.from({length:6},(_,i)=>"layout-"+(i+1));
 const alternativeApi=options.alternatives;
 function paintSave(){
  saveButton.hidden=typeof options.save!=="function";saveButton.disabled=saving||!dirty;
  const reloadButton=q('[data-action="reload"]');reloadButton.hidden=typeof options.reload!=="function";reloadButton.disabled=saving;
  saveButton.textContent=saving?"Saving…":"Save draft";
  saveStatus.textContent=saving?"Saving private draft…":dirty?(typeof options.save==="function"?"Unsaved draft changes. Save or export before closing.":"Unsaved draft changes. Cloud saving unavailable; export before closing."):options.status||"Draft geometry only.";
 }
 function paintAlternatives(resetName=false){
  const picker=q("[data-alternative-slot]"),selected=picker.value||alternativeSlots[0];
  picker.replaceChildren(...alternativeSlots.map((id,i)=>{const opt=document.createElement("option");opt.value=id;const row=alternativeRows.find(r=>r.id===id);opt.textContent=(i+1)+". "+(row?row.name:"Empty slot");return opt;}));
  picker.value=selected;
  const row=alternativeRows.find(r=>r.id===selected);
  if(resetName)q("[data-alternative-name]").value=row?.name||"";
  picker.disabled=alternativeBusy||!alternativeReady;
  q("[data-alternative-name]").disabled=alternativeBusy||!alternativeReady;
  q('[data-action="alternative-refresh"]').disabled=alternativeBusy||!alternativeApi;
  q('[data-action="alternative-save"]').disabled=alternativeBusy||!alternativeReady||!alternativeApi;
  q('[data-action="alternative-restore"]').disabled=alternativeBusy||!alternativeReady||!row||!alternativeApi;
 }
 function alternativeMessage(text){q("[data-alternative-status]").textContent=text;}
 async function refreshAlternatives(){
  if(alternativeBusy)return;
  if(!alternativeApi){alternativeMessage("Cloud alternatives require an authorized connected organizer. Save or export the working draft instead.");paintAlternatives(true);return;}
  alternativeBusy=true;paintAlternatives();alternativeMessage("Loading saved alternatives…");
  try{
   const rows=await alternativeApi.list();
   if(!root.isConnected)return;
   alternativeRows=rows.filter(r=>alternativeSlots.includes(r.id)&&typeof r.name==="string"&&Number.isSafeInteger(r.revision)&&r.revision>0);
   alternativeReady=true;alternativeMessage("Choose a slot to save or restore. Each slot is independent.");
  }catch(error){alternativeReady=false;alternativeMessage(error.message||"Could not load alternatives.");}
  finally{alternativeBusy=false;if(root.isConnected)paintAlternatives(true);}
 }
 async function saveAlternative(){
  if(alternativeBusy||!alternativeReady||!alternativeApi||saving||drag||referenceBusy)return;
  const id=q("[data-alternative-slot]").value,row=alternativeRows.find(r=>r.id===id),name=q("[data-alternative-name]").value.trim();
  if(!alternativeSlots.includes(id)||!name||name.length>80){alternativeMessage("Enter a layout name up to 80 characters.");return;}
  if(row&&!confirm("Replace the saved alternative “"+row.name+"”? The working draft will not change."))return;
  alternativeBusy=true;paintAlternatives();alternativeMessage("Saving alternative…");
  try{
   const copy=validatePlan(plan),seats=validateDraftAssignments(copy,assignments);
   const revision=await alternativeApi.save(id,name,copy,seats,row?.revision||0);
   if(!root.isConnected)return;
   alternativeRows=alternativeRows.filter(r=>r.id!==id).concat({id,name,revision});
   alternativeMessage("Alternative saved. The working draft and official seating are unchanged.");
  }catch(error){alternativeReady=false;alternativeMessage((error.message||"Save failed.")+" Refresh the list before retrying.");}
  finally{alternativeBusy=false;if(root.isConnected)paintAlternatives(true);}
 }
 async function restoreAlternative(){
  if(alternativeBusy||!alternativeReady||!alternativeApi||saving||drag||referenceBusy)return;
  const id=q("[data-alternative-slot]").value,row=alternativeRows.find(r=>r.id===id);
  if(!row)return;
  if(!confirm("Restore “"+row.name+"” into the working draft? This replaces the current geometry and draft seat assignments. Save the current arrangement as an alternative first if you need it later. Undo can restore it in this editing session."))return;
  const version=editRevision;alternativeBusy=true;paintAlternatives();alternativeMessage("Loading alternative…");
  try{
   const saved=await alternativeApi.load(id,row.revision);
   if(!root.isConnected)return;
   if(version!==editRevision||saving||drag||referenceBusy)throw Error("The working draft changed during loading. Restore again when finished editing.");
   const next=validatePlan(saved.plan),seats=validateDraftAssignments(next,saved.assignments);
   multi=false;seatingMode=false;q('[data-action="multi"]').setAttribute("aria-pressed","false");q('[data-action="seating"]').setAttribute("aria-pressed","false");setTool("select");
   action(()=>{plan=next;assignments=seats;floorId=next.floors[0].id;selectedId="";seatId="";groupIds.clear();zoom=1;pan={x:0,y:0};});
   if(plan===next)alternativeMessage("Alternative restored as unsaved working draft. Review, then Save draft. Official seating has not changed.");
   else alternativeMessage("Could not restore the alternative. The working draft was retained.");
  }catch(error){alternativeMessage(error.message||"Restore failed.");}
  finally{alternativeBusy=false;if(root.isConnected)paintAlternatives();}
 }
 function changed(){
  options.onChange?.(clone(plan),clone(assignments));dirty=true;editRevision++;migrationPreview=null;q('[data-action="migration-apply"]').disabled=true;q("[data-migration-results]").textContent="";paintSave();
 }
 async function saveDraft(){
  if(saving||!dirty||typeof options.save!=="function")return;
  saving=true;const revision=editRevision;paintSave();
  try{
   await options.save(validatePlan(plan),validateDraftAssignments(plan,assignments));
   if(revision===editRevision){dirty=false;options.status="Private venue draft saved.";}
  }catch(error){options.status="";message(error?.message||"Draft save failed.");}
  finally{saving=false;paintSave();}
 }
 function remember(){past.push(snapshot());if(past.length>50)past.shift();future=[];}
 function restore(s){if(mode==="calibrate")setTool("select");plan=s.plan;assignments=s.assignments;floorId=s.floorId;selectedId=s.selectedId;groupIds=new Set(s.groupIds||[]);seatId="";segmentStart=null;segmentEnd=null;measurement=null;zoom=1;pan={x:0,y:0};render();}
 function action(mutator){const before=snapshot();try{mutator();assignments=validateDraftAssignments(plan,assignments);changed();past.push(before);if(past.length>50)past.shift();future=[];render();message("Draft updated.");}catch(e){plan=before.plan;assignments=before.assignments;floorId=before.floorId;selectedId=before.selectedId;groupIds=new Set(before.groupIds||[]);render();message(e.message);}}
 const categories=[...new Set(Object.values(CATALOG).map(o=>o.category))];
 function libraryIcon(type){const round=["round","oval","cake","floral"].includes(type),chair=type==="chair",table=isTable(type);return '<svg viewBox="0 0 32 32" aria-hidden="true" focusable="false">'+(round?'<ellipse cx="16" cy="16" rx="9" ry="8"/>':'<rect x="7" y="8" width="18" height="16" rx="2"/>')+(table?'<path d="M12 4h8 M12 28h8 M4 12v8 M28 12v8"/>':chair?'<path d="M8 9h16 M8 12h16"/>':type==="stairs"?'<path d="M8 12h16 M8 16h16 M8 20h16"/>':type==="door"?'<path d="M8 24V8h16 M8 8a16 16 0 0 1 16 16"/>':'')+'</svg>';}
 q("[data-library]").innerHTML=categories.map(cat=>'<details '+(cat==="Tables"||cat==="Architecture"?"open":"")+'><summary>'+esc(cat)+'</summary><div class="venue-object-grid">'+Object.entries(CATALOG).filter(([,s])=>s.category===cat).map(([type,s])=>'<button type="button" data-add="'+type+'">'+libraryIcon(type)+'<span>'+esc(s.label)+'</span></button>').join("")+'</div></details>').join("");
 q('[data-library-search]').addEventListener('input',e=>{const term=e.target.value.trim().toLowerCase();for(const section of q('[data-library]').querySelectorAll('details')){let hits=0;for(const b of section.querySelectorAll('[data-add]')){b.hidden=!CATALOG[b.dataset.add].label.toLowerCase().includes(term);if(!b.hidden)hits++;}section.hidden=!hits;if(term&&hits)section.open=true;}});
 function applyViewBox(){const f=floor();const w=(f.width+1.5)/zoom,h=(f.height+1.5)/zoom;canvas.setAttribute("viewBox",[f.width/2-w/2+pan.x,f.height/2-h/2+pan.y,w,h].join(" "));q("[data-zoom]").textContent=Math.round(zoom*100)+"%";}
 const guestIndex=new Map(guests.filter(g=>!g.archived).map(g=>[g.id,g]));
 let indexedAssignments=null,assignmentIndex=new Map();
 function occupant(id){if(indexedAssignments!==assignments){indexedAssignments=assignments;assignmentIndex=new Map(assignments.map(a=>[a.seatId,a]));}return assignmentIndex.get(id);}
 function seatColor(id){const a=occupant(id);if(!a)return "#dce8dd";const g=guestIndex.get(a.guestId);return !g||g.rsvp==="No"?"#e8b5b0":g.rsvp==="Yes"?"#91c9a0":"#f0d395";}
 function draw(){
  const f=floor();applyViewBox();canvas.replaceChildren();
  const defs=svg("defs"),pattern=svg("pattern",{id:"venue-grid",width:1,height:1,patternUnits:"userSpaceOnUse"});pattern.append(svg("path",{d:"M 1 0 H 0 V 1",fill:"none",stroke:"#b8c7c6","stroke-width":.025}));defs.append(pattern);canvas.append(defs);
  canvas.append(svg("rect",{x:0,y:0,width:f.width,height:f.height,fill:"#fffdf8",stroke:"#556d67","stroke-width":.045}));
  if(f.reference?.visible){const r=f.reference;canvas.append(svg("image",{"data-reference-image":"",href:r.data,x:r.x,y:r.y,width:r.width,height:referenceHeight(r),opacity:r.opacity,preserveAspectRatio:"none","pointer-events":"none"}));}
  canvas.append(svg("rect",{x:0,y:0,width:f.width,height:f.height,fill:"url(#venue-grid)","pointer-events":"none"}));
  canvas.append(svg("text",{x:f.width/2,y:-.22,"font-size":.22,"text-anchor":"middle",fill:"#47635b"},f.width.toFixed(2)+" m"));
  canvas.append(svg("text",{x:-.28,y:f.height/2,"font-size":.22,"text-anchor":"middle",fill:"#47635b",transform:"rotate(-90 -.28 "+f.height/2+")"},f.height.toFixed(2)+" m"));
  for(const o of f.objects){
   const g=svg("g",{"data-object":o.id,transform:"translate("+o.x+" "+o.y+") rotate("+o.angle+")",class:o.id===selectedId||groupIds.has(o.id)?"venue-selected":"",tabindex:0,role:"button","aria-label":o.label+", "+o.seats.length+" seats"});
   const fill=seatingMode&&!isTable(o.type)&&o.seats.length===1?seatColor(o.seats[0].id):palettes[CATALOG[o.type].category]||"#d9e1d6",stroke=o.id===selectedId||groupIds.has(o.id)?"#327c70":showWarnings&&warningIds.has(o.id)?"#a85b38":"#647d74";
   const attrs={fill,stroke,"stroke-width":o.id===selectedId||groupIds.has(o.id)||showWarnings&&warningIds.has(o.id)?.055:.027};
   if(["round","oval"].includes(o.type))g.append(svg("ellipse",{cx:0,cy:0,rx:o.w/2,ry:o.h/2,...attrs}));
   else g.append(svg("rect",{x:-o.w/2,y:-o.h/2,width:o.w,height:o.h,rx:Math.min(.08,o.h/4),...attrs}));
   if(o.type==="stairs"){for(let i=1;i<8;i++)g.append(svg("path",{d:"M "+(-o.w/2)+" "+(-o.h/2+i*o.h/8)+" h "+o.w,stroke:"#647d74","stroke-width":.025,"pointer-events":"none"}));}
   if(o.type==="door")g.append(svg("path",{d:"M "+(-o.w/2)+" 0 v "+o.w+" a "+o.w+" "+o.w+" 0 0 0 "+o.w+" "+(-o.w),fill:"none",stroke:"#647d74","stroke-width":.025,"stroke-dasharray":".08 .05","pointer-events":"none"}));
   if(isTable(o.type))for(const s of seatPositions(o)){
    const chair=svg("g",{transform:"translate("+s.x+" "+s.y+") rotate("+s.angle+")","data-seat":s.id});
    chair.append(svg("rect",{x:-o.chairWidth/2,y:-o.chairDepth/2,width:o.chairWidth,height:o.chairDepth,rx:.06,fill:seatingMode?seatColor(s.id):"#dce8dd",stroke:s.id===seatId&&seatingMode?"#1a5e9c":stroke,"stroke-width":s.id===seatId&&seatingMode?.065:.025}),svg("path",{d:"M "+(-o.chairWidth*.35)+" "+(-o.chairDepth*.35)+" h "+o.chairWidth*.7,stroke,"stroke-width":.035}),svg("text",{x:0,y:.055,"font-size":.16,"text-anchor":"middle",fill:"#385149","pointer-events":"none"},s.number));
    if(seatingMode){const a=occupant(s.id),guest=guestIndex.get(a?.guestId);chair.append(svg("title",{},o.label+" · Seat "+s.number+" · "+(a?guest?.name||"Unavailable guest":"Available")));}
    g.append(chair);
   }
   if(!["wall","window","door","entrance","chair","column"].includes(o.type)){
    const label=svg("text",{x:0,y:.04,"font-size":Math.min(.24,o.h*.28,o.w/Math.max(5,o.label.length)*1.55),"text-anchor":"middle",fill:"#354d44","pointer-events":"none"},o.label);g.append(label);
   }
   if(o.locked)g.append(svg("text",{x:0,y:-o.h/2-.12,"font-size":.17,"text-anchor":"middle",fill:"#57665e","pointer-events":"none"},"Locked"));
   canvas.append(g);
  }
  drawGuide();drawHandles();
 }
 function drawHandles(){
  const o=selected();if(!o||o.locked||multi||seatingMode||mode!=="select")return;
  const scale=Math.max(.001,Math.abs(canvas.getScreenCTM()?.a||40)),r=7/scale,hit=19/scale,offset=30/scale;
  const g=svg("g",{transform:"translate("+o.x+" "+o.y+") rotate("+o.angle+")","data-transform-handles":""});
  g.append(svg("rect",{x:-o.w/2,y:-o.h/2,width:o.w,height:o.h,fill:"none",stroke:"#24648a","stroke-width":1.4/scale,"stroke-dasharray":4/scale+" "+3/scale,"pointer-events":"none"}));
  g.append(svg("line",{x1:0,y1:-o.h/2,x2:0,y2:-o.h/2-offset,stroke:"#24648a","stroke-width":1.4/scale,"pointer-events":"none"}));
  for(const [kind,x,y] of [["resize",o.w/2,o.h/2],["rotate",0,-o.h/2-offset]]){
   const h=svg("g",{"data-handle":kind,transform:"translate("+x+" "+y+")","aria-label":kind==="resize"?"Drag to resize":"Drag to rotate"});
   h.append(svg("circle",{r:hit,fill:"transparent"}),svg(kind==="resize"?"rect":"circle",kind==="resize"?{x:-r,y:-r,width:r*2,height:r*2,rx:r*.25,fill:"#fffdf8",stroke:"#24648a","stroke-width":2/scale,"pointer-events":"none"}:{r,fill:"#fffdf8",stroke:"#24648a","stroke-width":2/scale,"pointer-events":"none"}));
   h.append(svg("title",{},kind==="resize"?"Resize about center":"Rotate about center"));g.append(h);
  }
  canvas.append(g);
 }
 function field(name,label,value,min,max,step="any",disabled=false){return '<label>'+esc(label)+'<input name="'+name+'" type="number" value="'+esc(value)+'" min="'+min+'" max="'+max+'" step="'+step+'" required '+(disabled?"disabled":"")+'></label>';}
 function renderProps(){
  const f=floor(),o=selected();
  if(multi){props.innerHTML='<p><strong>'+groupIds.size+' objects selected</strong></p><p>Tap objects to add or remove them. Alignment uses object centers.</p><div class="venue-object-actions"><button data-action="align-x">Align X</button><button data-action="align-y">Align Y</button><button data-action="distribute-x">Space horizontally</button><button data-action="distribute-y">Space vertically</button><button data-action="group-copy">Duplicate selection</button><button data-action="group-clear">Clear selection</button></div>';return;}
  if(!o){props.innerHTML='<form data-floor-form><label>Floor name<input name="name" maxlength="80" value="'+esc(f.name)+'" required></label><div class="venue-fields">'+field("width","Width (m)",f.width,2,100)+field("height","Length (m)",f.height,2,100)+'</div><button type="submit">Apply floor dimensions</button></form><p>Select an object to adjust its size, rotation and chairs.</p>';return;}
  const table=isTable(o.type),seated=CATALOG[o.type].capacity!==undefined,round=["round","square"].includes(o.type),sideAllowed=table&&!["round","oval"].includes(o.type);
  props.innerHTML='<form data-object-form><label>Object name<input name="label" maxlength="80" value="'+esc(o.label)+'" required></label><div class="venue-fields">'+field("w",o.type==="round"?"Diameter (m)":"Width (m)",o.w,.05,100,"any")+field("h","Length (m)",o.h,.05,100,"any",round)+field("x","X (m)",o.x,-100,200,"any")+field("y","Y (m)",o.y,-100,200,"any")+field("angle","Rotation (°)",o.angle,0,360,"any")+'</div>'+
   (seated?'<fieldset><legend>Seating</legend><div class="venue-fields">'+field("capacity","Seat count",o.seats.length,0,o.type==="chair"?1:100,"1",o.arrangement==="sides")+field("chairWidth","Chair width (m)",o.chairWidth,.2,1.5,".01")+field("chairDepth","Chair depth (m)",o.chairDepth,.2,1.5,".01")+field("seatGap","Table gap (m)",o.seatGap,0,2,".01")+'</div>'+(sideAllowed?'<label>Chair arrangement<select name="arrangement"><option value="auto" '+(o.arrangement==="auto"?"selected":"")+'>Automatic</option><option value="sides" '+(o.arrangement==="sides"?"selected":"")+'>Per side</option></select></label><div data-sides class="venue-fields" '+(o.arrangement==="sides"?"":"hidden")+'>'+["Top","Bottom","Left end","Right end"].map((l,i)=>field("side"+i,l,o.sides[i],0,100,"1")).join("")+'</div>':"")+'</fieldset>':"")+
   '<label class="venue-check"><input type="checkbox" name="locked" '+(o.locked?"checked":"")+'> Lock position</label><button type="submit">Apply changes</button><div class="venue-object-actions"><button type="button" data-action="duplicate">Duplicate</button><button type="button" data-action="delete">Remove</button><button type="button" data-action="rotate-quarter">Rotate 90°</button><button type="button" data-action="save-preset">Save preset</button></div>'+(plan.floors.length>1?'<label>Move to floor<select data-target-floor>'+plan.floors.filter(fl=>fl.id!==f.id).map(fl=>'<option value="'+esc(fl.id)+'">'+esc(fl.name)+'</option>').join("")+'</select></label><button type="button" data-action="move-floor">Move to selected floor</button>':"")+'</form>'+seatWarnings(o).map(w=>'<p class="venue-warning">'+esc(w)+'</p>').join("");
 }
 function renderSeating(){
  const panel=q("[data-seating-panel]");panel.hidden=!seatingMode;if(!seatingMode)return;
  const summary=draftSeatingSummary(plan,assignments,guests);
  q("[data-seating-summary]").textContent=summary.assigned+" / "+summary.capacity+" seats assigned · "+summary.parties.filter(g=>g.assigned<g.reserved&&g.rsvp!=="No").length+" parties with unassigned seats"+(summary.unavailable?" · "+summary.unavailable+" assignments need review":"");
  const party=q("[data-party]"),filtered=summary.parties.filter(g=>String(g.name||"").toLowerCase().includes(guestSearch.toLowerCase())||g.id===partyId);
  party.innerHTML='<option value="">Select guest party</option>'+filtered.map(g=>'<option value="'+esc(g.id)+'" '+(g.id===partyId?"selected":"")+'>'+esc(g.name||"Unnamed party")+' · '+g.assigned+'/'+g.reserved+' assigned · '+esc(g.rsvp||"Pending")+'</option>').join("");
  const g=summary.parties.find(g=>g.id===partyId),o=selected();
  q("[data-party-info]").textContent=g?g.assigned+" assigned · "+g.reserved+" reserved · "+g.confirmed+" confirmed"+(g.assigned>g.reserved?" · Review excess seats":""):"Select a guest or family.";
  const controls=q("[data-seat-controls]");
  if(!o?.seats.length){controls.innerHTML="<p>Select a table, chair or bench on the plan.</p>";return;}
  const free=availableSeats(plan,assignments,o.id);
  controls.innerHTML='<h4>'+esc(o.label)+' · '+(o.seats.length-free.length)+' / '+o.seats.length+' assigned</h4><div class="venue-seat-buttons">'+o.seats.map(s=>{const a=occupant(s.id),name=guests.find(g=>g.id===a?.guestId)?.name;return '<button type="button" data-select-seat="'+esc(s.id)+'" aria-pressed="'+(s.id===seatId)+'" style="background:'+seatColor(s.id)+'">'+s.number+' · '+esc(a?name||"Unavailable":"Free")+'</button>';}).join("")+'</div><div class="venue-assignment-actions"><button data-action="assign-seat" '+(!g||!o.seats.some(s=>s.id===seatId)||occupant(seatId)?"disabled":"")+'>Assign selected seat</button><button data-action="assign-party" '+(!g||g.assigned>=g.reserved||!free.length?"disabled":"")+'>Assign remaining party here</button><button data-action="release-seat" '+(!o.seats.some(s=>s.id===seatId)||!occupant(seatId)?"disabled":"")+'>Release selected seat</button></div>';
 }
 function renderReference(){
  const r=floor().reference,controls=q("[data-reference-controls]");
  q('[data-action="reference-import"]').disabled=referenceBusy||saving;
  controls.innerHTML=r?'<p><strong>'+ (r.calibrated?"Scale calibrated":"Scale not yet calibrated")+'</strong> · '+r.pixelWidth+' × '+r.pixelHeight+' px · '+Math.round(r.data.length/1024)+' KB in draft</p><form data-reference-form><div class="venue-reference-fields">'+field("width","Image width (m)",r.width,.05,200)+field("x","Image left (m)",r.x,-200,200)+field("y","Image top (m)",r.y,-200,200)+field("opacity","Opacity (0.1–1)",r.opacity,.1,1,".05")+'</div><label class="venue-check"><input name="visible" type="checkbox" '+(r.visible?"checked":"")+'> Show reference image</label><div class="venue-reference-actions"><button type="submit">Apply reference settings</button><button type="button" data-action="reference-fit">Fit to floor</button><button type="button" data-action="reference-remove">Remove image</button></div></form><div class="venue-calibrate"><label>Known distance (m)<input type="number" data-known-distance min=".05" max="200" step="any" value="'+esc(calibrationMeters||"")+'" placeholder="e.g. 5"></label><button data-action="reference-calibrate" aria-pressed="'+(mode==="calibrate")+'" '+(!r.visible?"disabled":"")+'>Calibrate using two points</button><p>Enter a known distance, then tap its two endpoints on the image. Furniture and floor dimensions will not change.</p></div>':'<p>No image for this floor. Choose a PNG or JPEG (up to 15 MB). A compressed copy is saved in the private draft, not the original file.</p>';
 }
 function referenceMessage(text){q("[data-reference-status]").textContent=text;message(text);}
 function renderWarnings(){
  const panel=q("[data-layout-warnings]");panel.hidden=!showWarnings;warningIds=new Set();if(!showWarnings)return;
  const result=layoutWarnings(floor());for(const w of result.warnings)for(const id of w.ids)warningIds.add(id);
  panel.innerHTML='<strong>'+result.warnings.length+(result.truncated?"+":"")+' possible layout issues</strong><p>Approximate furniture and chair footprints. Review actual clearances with your venue. Door openings, aisle widths and emergency egress are not validated.</p>'+(result.warnings.length?'<div class="venue-warning-list">'+result.warnings.map(w=>'<p>'+esc(w.message)+'</p>').join("")+'</div>':"<p>No overlapping furniture footprints or furniture outside floor boundaries detected.</p>");
 }
 function render(){
  const f=floor();groupIds=new Set([...groupIds].filter(id=>f.objects.some(o=>o.id===id)));renderWarnings();floorId=f.id;q("[data-floor]").innerHTML=plan.floors.map(fl=>'<option value="'+esc(fl.id)+'" '+(fl.id===f.id?"selected":"")+'>'+esc(fl.name)+'</option>').join("");
  q("[data-floor-label]").textContent=f.name+" · "+f.width.toFixed(2)+" × "+f.height.toFixed(2)+" m";
  q("[data-summary]").textContent=f.objects.length+" objects · "+f.objects.reduce((n,o)=>n+o.seats.length,0)+" seats";
  q('[data-action="undo"]').disabled=!past.length;q('[data-action="redo"]').disabled=!future.length;
  q("[data-inventory]").innerHTML=inventory(plan).map(g=>'<div>'+esc(g.label)+' · '+g.w.toFixed(2)+' × '+g.h.toFixed(2)+' m · '+g.capacity+' seats <strong>× '+g.quantity+'</strong></div>').join("")||"No furniture placed yet.";
  q("[data-presets]").innerHTML=plan.presets.map(p=>'<div class="venue-preset-row"><button type="button" data-preset="'+esc(p.id)+'">'+esc(p.name)+'</button><button type="button" data-remove-preset="'+esc(p.id)+'" aria-label="Remove preset '+esc(p.name)+'">×</button></div>').join("")||"<p>No saved presets yet. Select furniture, then Save preset.</p>";
  draw();renderProps();renderSeating();renderReference();exportsPanel.refresh();
 }
 function drawGuide(){
  canvas.querySelector("[data-measure-guide]")?.remove();const a=segmentStart||measurement?.a,b=segmentStart?segmentEnd:measurement?.b;if(!a||!b)return;
  const d=segmentMeasure(a,b),g=svg("g",{"data-measure-guide":"","pointer-events":"none"});
  g.append(svg("line",{x1:a.x,y1:a.y,x2:b.x,y2:b.y,stroke:"#24648a","stroke-width":.04,"stroke-dasharray":".12 .06"}));
  for(const p of [a,b])g.append(svg("circle",{cx:p.x,cy:p.y,r:.07,fill:"#24648a"}));
  g.append(svg("text",{x:d.x,y:d.y-.14,fill:"#174b76","font-size":.25,"text-anchor":"middle",stroke:"#fffdf8","stroke-width":.035,"paint-order":"stroke"},d.length.toFixed(2)+" m"));canvas.append(g);
 }
 function setTool(next){if(next!=="select"){multi=false;groupIds.clear();q('[data-action="multi"]').setAttribute("aria-pressed","false");renderProps();}mode=next;segmentStart=null;segmentEnd=null;measurement=null;for(const [name,value] of [["pan","pan"],["wall-tool","wall"],["measure-tool","measure"]])q('[data-action="'+name+'"]').setAttribute("aria-pressed",String(mode===value));canvas.classList.toggle("is-panning",mode==="pan");canvas.classList.toggle("is-drawing",mode==="wall"||mode==="measure"||mode==="calibrate");q("[data-tool-hint]").textContent=mode==="wall"?"Tap start and end of wall · Esc cancels":mode==="measure"?"Tap two points to measure · Esc clears":mode==="calibrate"?"Tap two known endpoints on the image · Esc cancels":mode==="pan"?"Drag the canvas to pan":"Drag to move · Pan mode to navigate";draw();}
 function gridPoint(p){return {x:Math.max(0,Math.min(floor().width,snapEnabled?snap(p.x):p.x)),y:Math.max(0,Math.min(floor().height,snapEnabled?snap(p.y):p.y))};}
 function point(event){const p=canvas.createSVGPoint();p.x=event.clientX;p.y=event.clientY;return p.matrixTransform(canvas.getScreenCTM().inverse());}
 root.addEventListener("click",e=>{
  const b=e.target.closest("button");if(!b||!root.contains(b))return;
  if(saving&&b.dataset.action!=="export"){message("Finish saving the draft first.");return;}
  if(b.dataset.preset){multi=false;groupIds.clear();q('[data-action="multi"]').setAttribute("aria-pressed","false");setTool("select");const p=plan.presets.find(p=>p.id===b.dataset.preset);if(p)action(()=>{if(floor().objects.length>=500)throw Error("Floor object limit reached.");const o=instantiatePreset(p,floor().width/2,floor().height/2);floor().objects.push(o);selectedId=o.id;});return;}
  if(b.dataset.removePreset){action(()=>{plan.presets=plan.presets.filter(p=>p.id!==b.dataset.removePreset);});return;}
  if(b.dataset.add){multi=false;groupIds.clear();q('[data-action="multi"]').setAttribute("aria-pressed","false");setTool("select");action(()=>{const f=floor(),o=createObject(b.dataset.add,f.width/2,f.height/2);if(f.objects.length>=500)throw Error("Floor object limit reached.");if(isTable(o.type))o.label="T"+String(plan.floors.flatMap(x=>x.objects).filter(x=>isTable(x.type)).length+1).padStart(2,"0");f.objects.push(o);selectedId=o.id;});return;}
  if(b.dataset.selectSeat){seatId=b.dataset.selectSeat;draw();renderSeating();return;}
  const a=b.dataset.action;if(!a)return;
  if(a==="focus-workspace"){const on=root.classList.toggle("venue-focus");b.setAttribute("aria-pressed",String(on));b.textContent=on?"Exit focus":"Focus canvas";if(on){root.scrollTop=0;b.focus({preventScroll:true});}draw();return;}
  if(a==="toggle-library"||a==="toggle-properties"){const key=a==="toggle-library"?"library":"properties",hidden=root.classList.toggle("venue-hide-"+key);b.setAttribute("aria-pressed",String(!hidden));draw();return;}
  if(a==="export-panel"){const panel=q("[data-venue-export-host]");panel.hidden=!panel.hidden;b.setAttribute("aria-expanded",String(!panel.hidden));if(!panel.hidden){exportsPanel.refresh();panel.scrollIntoView({block:"nearest"});}return;}
  if(a==="alternatives-panel"){const panel=q("[data-alternatives-panel]");panel.hidden=!panel.hidden;b.setAttribute("aria-expanded",String(!panel.hidden));if(!panel.hidden){panel.scrollIntoView({block:"nearest"});if(!alternativeReady)void refreshAlternatives();}return;}
  if(a==="alternative-refresh"){void refreshAlternatives();return;}
  if(a==="alternative-save"){void saveAlternative();return;}
  if(a==="alternative-restore"){void restoreAlternative();return;}
  if(a==="reference-panel"){const panel=q("[data-reference-panel]");panel.hidden=!panel.hidden;b.setAttribute("aria-expanded",String(!panel.hidden));if(!panel.hidden)panel.scrollIntoView({block:"nearest"});return;}
  if(a==="reference-import"){if(!referenceBusy&&!drag)q("[data-reference-file]").click();return;}
  if(a==="reference-remove"&&floor().reference){if(confirm("Remove this floor’s tracing image? Walls, furniture and seats will stay unchanged.")){setTool("select");action(()=>{delete floor().reference;});}return;}
  if(a==="reference-fit"&&floor().reference){setTool("select");action(()=>{floor().reference=fitReference(floor(),floor().reference);});return;}
  if(a==="reference-calibrate"&&floor().reference?.visible){const n=Number(q("[data-known-distance]").value);if(!Number.isFinite(n)||n<.05||n>200){referenceMessage("Enter a known distance between 0.05 and 200 meters.");return;}calibrationMeters=n;if(seatingMode){seatingMode=false;q('[data-action="seating"]').setAttribute("aria-pressed","false");renderSeating();}setTool(mode==="calibrate"?"select":"calibrate");renderReference();if(mode==="calibrate"){referenceMessage("Tap the first known point on the image.");canvas.scrollIntoView({block:"nearest"});}return;}
  if(a==="warnings"){showWarnings=!showWarnings;b.setAttribute("aria-pressed",String(showWarnings));render();return;}
  if(a==="multi"){setTool("select");if(seatingMode){seatingMode=false;q('[data-action="seating"]').setAttribute("aria-pressed","false");}multi=!multi;groupIds=new Set(multi&&selectedId?[selectedId]:[]);b.setAttribute("aria-pressed",String(multi));render();return;}
  if(a==="group-clear"){groupIds.clear();selectedId="";render();return;}
  if(["align-x","align-y","distribute-x","distribute-y"].includes(a)){action(()=>alignObjects(floor(),[...groupIds],a.at(-1),a.startsWith("distribute")));return;}
  if(a==="group-copy"){action(()=>{const f=floor(),objects=f.objects.filter(o=>groupIds.has(o.id));if(!objects.length)throw Error("Select objects first.");if(f.objects.length+objects.length>500)throw Error("Floor object limit reached.");const copies=objects.map(o=>duplicateObject(o));f.objects.push(...copies);groupIds=new Set(copies.map(o=>o.id));selectedId=copies.at(-1).id;});return;}
  if(a==="migration-preview"){try{migrationPreview=previewLegacySeating(plan,assignments,guests,legacyTables);q("[data-migration-results]").innerHTML='<p>'+migrationPreview.added+' seats can be allocated. '+migrationPreview.rows.filter(r=>r.status==="Review").length+' parties need review.</p><div class="venue-migration-rows">'+migrationPreview.rows.map(r=>'<p><strong>'+esc(r.name)+' · '+esc(r.table)+'</strong> — '+esc(r.reason)+'</p>').join("")+'</div>';q('[data-action="migration-apply"]').disabled=!migrationPreview.added;}catch(error){message(error.message);}return;}
  if(a==="migration-apply"){if(!migrationPreview?.added||!confirm("Apply the suggested seat assignments to this working draft? Official seating will remain unchanged."))return;action(()=>{assignments=previewLegacySeating(plan,assignments,guests,legacyTables).assignments;});return;}
  if(a==="seating"){multi=false;groupIds.clear();q('[data-action="multi"]').setAttribute("aria-pressed","false");setTool("select");seatingMode=!seatingMode;seatId="";b.setAttribute("aria-pressed",String(seatingMode));render();if(seatingMode)q("[data-seating-panel]").scrollIntoView({block:"nearest"});return;}
  if(a==="assign-seat"&&selected()?.seats.some(s=>s.id===seatId))action(()=>{assignments=draftAssign(plan,assignments,guests,partyId,[seatId]);});
  if(a==="assign-party"&&selected())action(()=>{const g=draftSeatingSummary(plan,assignments,guests).parties.find(g=>g.id===partyId);if(!g)throw Error("Select a guest party.");const count=g.reserved-g.assigned,free=availableSeats(plan,assignments,selected().id);if(count<1||free.length<count)throw Error("Not enough free seats for the remaining party at this table.");assignments=draftAssign(plan,assignments,guests,partyId,free.slice(0,count).map(s=>s.id));});
  if(a==="release-seat"&&selected()?.seats.some(s=>s.id===seatId))action(()=>{assignments=assignments.filter(a=>a.seatId!==seatId);});
  if(a==="add-floor"){multi=false;groupIds.clear();q('[data-action="multi"]').setAttribute("aria-pressed","false");setTool("select");action(()=>{if(plan.floors.length>=12)throw Error("Floor limit reached.");const f=createFloor("Floor "+(plan.floors.length+1));plan.floors.push(f);floorId=f.id;selectedId="";zoom=1;pan={x:0,y:0};});}
  if(a==="undo"&&past.length){future.push(snapshot());restore(past.pop());changed();}
  if(a==="redo"&&future.length){past.push(snapshot());restore(future.pop());changed();}
  if(a==="zoom-in"||a==="zoom-out"){zoom=Math.min(6,Math.max(.4,zoom*(a==="zoom-in"?1.25:.8)));draw();}
  if(a==="fit"){zoom=1;pan={x:0,y:0};draw();}
  if(a==="pan"){setTool(mode==="pan"?"select":"pan");return;}
  if(a==="wall-tool"||a==="measure-tool"){const next=a==="wall-tool"?"wall":"measure";if(seatingMode){seatingMode=false;q('[data-action="seating"]').setAttribute("aria-pressed","false");renderSeating();}setTool(mode===next?"select":next);return;}
  if(a==="rotate-quarter"&&selected())action(()=>{const o=selected();if(o.locked)throw Error("Unlock before rotating.");o.angle=(o.angle+90)%360;});
  if(a==="save-preset"&&selected()){const name=prompt("Name this reusable furniture preset",selected().label);if(name?.trim())action(()=>{if(plan.presets.length>=50)throw Error("Preset limit reached.");plan.presets.push(createPreset(selected(),name));});}
  if(a==="move-floor"&&selected()){const target=props.querySelector("[data-target-floor]")?.value;action(()=>{moveObjectToFloor(plan,selectedId,target);floorId=target;zoom=1;pan={x:0,y:0};measurement=null;segmentStart=null;segmentEnd=null;});}
  if(a==="snap"){snapEnabled=!snapEnabled;b.setAttribute("aria-pressed",String(snapEnabled));}
  if(a==="duplicate"&&selected())action(()=>{if(floor().objects.length>=500)throw Error("Floor object limit reached.");const o=duplicateObject(selected());floor().objects.push(o);selectedId=o.id;});
  if(a==="delete"&&selected())action(()=>{if(selected().locked)throw Error("Unlock this object before removing it.");floor().objects=floor().objects.filter(o=>o.id!==selectedId);selectedId="";});
  if(a==="save"){if(referenceBusy){message("Finish preparing the reference image before saving.");return;}if(drag){message("Finish moving the object before saving.");return;}void saveDraft();}
  if(a==="reload"&&!saving)options.reload?.();
  if(a==="export"){const url=URL.createObjectURL(new Blob([JSON.stringify(plan,null,2)],{type:"application/json"}));const link=document.createElement("a");link.href=url;link.download="wedding-venue-draft.json";link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);message("Geometry exported. Private guest assignments are excluded; use cloud Save draft to retain them.");}
  if(a==="import")q("[data-import]").click();
 });
 q("[data-alternative-slot]").addEventListener("change",()=>paintAlternatives(true));
 q("[data-reference-file]").addEventListener("change",async e=>{
  const file=e.target.files[0];e.target.value="";if(!file||referenceBusy||saving)return;
  const target=floorId,revision=editRevision;referenceBusy=true;renderReference();referenceMessage("Preparing compressed tracing image…");
  try{const image=await prepareReferenceImage(file);if(!host.isConnected||!root.isConnected)return;if(floorId!==target||editRevision!==revision||saving||drag)throw Error("The draft changed during image preparation. Choose the image again.");if(floor().reference&&!confirm("Replace this floor’s existing reference image?"))return;
   setTool("select");const next=fitReference(floor(),image);const candidate=clone(plan);candidate.floors.find(f=>f.id===target).reference=next;validateReferenceBudget(candidate);
   action(()=>{floor().reference=next;});if(floor().reference===next)referenceMessage("Reference imported. Calibrate using a known dimension before tracing.");
  }catch(error){referenceMessage(error.message||"Could not import the image.");}finally{referenceBusy=false;if(root.isConnected)renderReference();}
 });
 q("[data-reference-panel]").addEventListener("submit",e=>{if(!e.target.hasAttribute("data-reference-form"))return;e.preventDefault();if(saving||drag||!floor().reference)return;const data=new FormData(e.target),r=floor().reference;setTool("select");action(()=>{floor().reference=validateReference({...r,width:Number(data.get("width")),x:Number(data.get("x")),y:Number(data.get("y")),opacity:Number(data.get("opacity")),visible:data.has("visible"),calibrated:r.calibrated&&Number(data.get("width"))===r.width});});});
 q("[data-party]").addEventListener("change",e=>{partyId=e.target.value;renderSeating();});
 q("[data-guest-search]").addEventListener("input",e=>{guestSearch=e.target.value;renderSeating();});
 q("[data-floor]").addEventListener("change",e=>{if(saving){e.target.value=floorId;return;}if(mode==="calibrate")setTool("select");floorId=e.target.value;groupIds.clear();segmentStart=null;segmentEnd=null;measurement=null;selectedId="";zoom=1;pan={x:0,y:0};render();});
 q("[data-import]").addEventListener("change",async e=>{const file=e.target.files[0];e.target.value="";if(!file)return;try{if(file.size>5e6)throw Error("Draft file is too large.");const imported=validatePlan(JSON.parse(await file.text()));if(saving)throw Error("Finish saving before importing.");if(assignments.length&&!confirm("Replace geometry and clear all draft seat assignments? Official guest records will not change."))return;action(()=>{plan=imported;assignments=[];seatId="";floorId=plan.floors[0].id;selectedId="";zoom=1;pan={x:0,y:0};});message("Draft imported.");}catch(err){message("Import failed: "+err.message);}});
 props.addEventListener("change",e=>{if(e.target.name==="arrangement"){const manual=e.target.value==="sides";props.querySelector("[data-sides]").hidden=!manual;props.querySelector('[name="capacity"]').disabled=manual;}});
 props.addEventListener("submit",e=>{e.preventDefault();if(saving)return;const form=e.target,data=new FormData(form);action(()=>{
  if(form.hasAttribute("data-floor-form")){const f=floor(),next=createFloor(data.get("name"),data.get("width"),data.get("height"),f.id);Object.assign(f,{name:next.name,width:next.width,height:next.height});return;}
  const o=selected();if(!o)return;const patch={label:data.get("label"),w:Number(data.get("w")),h:data.has("h")?Number(data.get("h")):o.h,x:Number(data.get("x")),y:Number(data.get("y")),angle:Number(data.get("angle")),locked:data.has("locked")};
  if(o.locked&&(patch.x!==o.x||patch.y!==o.y||patch.angle!==o.angle)&&patch.locked)throw Error("Unlock before moving or rotating.");
  if(data.has("capacity"))patch.capacity=Number(data.get("capacity"));
  if(data.has("chairWidth"))Object.assign(patch,{chairWidth:Number(data.get("chairWidth")),chairDepth:Number(data.get("chairDepth")),seatGap:Number(data.get("seatGap")),arrangement:data.get("arrangement")||"auto",sides:[0,1,2,3].map(i=>Number(data.get("side"+i)))});
  floor().objects=floor().objects.map(item=>item.id===o.id?configureObject(o,patch):item);
 });});
 canvas.addEventListener("pointerdown",e=>{
  if(e.button!==0||saving||drag)return;canvas.focus({preventScroll:true});const p=point(e);
  if(mode==="calibrate"){const r=floor().reference;if(!r?.visible)return;const next={x:p.x,y:p.y};if(next.x<r.x||next.y<r.y||next.x>r.x+r.width||next.y>r.y+referenceHeight(r)){referenceMessage("Choose a point on the reference image.");return;}if(!segmentStart){segmentStart=next;segmentEnd=next;drawGuide();referenceMessage("Tap the second known point.");return;}const start=segmentStart;try{const calibrated=calibrateReference(r,start,next,calibrationMeters);setTool("select");action(()=>{floor().reference=calibrated;});if(floor().reference===calibrated)referenceMessage("Reference calibrated to "+calibrationMeters+" m. Furniture and floor dimensions unchanged.");}catch(error){segmentStart=null;segmentEnd=null;drawGuide();referenceMessage(error.message);}return;}
  if(mode==="wall"||mode==="measure"){const next=gridPoint(p);if(!segmentStart){segmentStart=next;segmentEnd=next;measurement=null;drawGuide();message("Choose the end point.");return;}const start=segmentStart;segmentStart=null;segmentEnd=null;if(mode==="wall"){action(()=>{if(floor().objects.length>=500)throw Error("Floor object limit reached.");const o=wallFromPoints(start,next);floor().objects.push(o);selectedId=o.id;});}else{measurement={a:start,b:next};drawGuide();message("Distance: "+segmentMeasure(start,next).length.toFixed(2)+" m");}return;}
  if(drag)return;
  if(mode==="pan"){drag={kind:"pan",clientX:e.clientX,clientY:e.clientY,pan:{...pan},matrix:canvas.getScreenCTM()};canvas.setPointerCapture(e.pointerId);return;}
  const handle=e.target.closest("[data-handle]"),old=selected();
  if(handle&&old&&!old.locked&&!multi&&!seatingMode){drag={kind:handle.dataset.handle,before:snapshot(),object:clone(old),px:p.x,py:p.y};canvas.setPointerCapture(e.pointerId);return;}
  const target=e.target.closest("[data-object]");
  if(multi){const id=target?.dataset.object;if(id){if(groupIds.has(id))groupIds.delete(id);else groupIds.add(id);selectedId=[...groupIds].at(-1)||"";}else{groupIds.clear();selectedId="";}render();return;}
  selectedId=target?.dataset.object||"";const o=selected();seatId=e.target.closest("[data-seat]")?.dataset.seat||(o?.seats.length===1?o.seats[0].id:"");draw();renderProps();renderSeating();
  if(seatingMode)return;
  if(o&&!o.locked){drag={kind:"move",before:snapshot(),x:o.x,y:o.y,px:p.x,py:p.y};canvas.setPointerCapture(e.pointerId);}
 });
 let framePending=0;
 function scheduleDraw(){if(!framePending)framePending=requestAnimationFrame(()=>{framePending=0;if(root.isConnected)draw();});}
 canvas.addEventListener("pointermove",e=>{if(segmentStart&&(mode==="wall"||mode==="measure"||mode==="calibrate")){const p=point(e);segmentEnd=mode==="calibrate"?{x:Math.max(-100,Math.min(200,p.x)),y:Math.max(-100,Math.min(200,p.y))}:gridPoint(p);drawGuide();return;}if(!drag)return;if(drag.kind==="resize"||drag.kind==="rotate"){const p=point(e),o=drag.object;if(!selected())return;try{const next=drag.kind==="resize"?resizeFromHandle(o,p,snapEnabled?.1:0):rotateFromHandle(o,p,snapEnabled?15:0);floor().objects=floor().objects.map(item=>item.id===o.id?next:item);scheduleDraw();message(drag.kind==="resize"?next.w.toFixed(2)+" × "+next.h.toFixed(2)+" m":next.angle.toFixed(0)+"°");}catch(error){message(error.message);}return;}if(drag.kind==="pan"){pan.x=drag.pan.x-(e.clientX-drag.clientX)/drag.matrix.a;pan.y=drag.pan.y-(e.clientY-drag.clientY)/drag.matrix.d;applyViewBox();return;}const o=selected();if(!o)return;const p=point(e),x=drag.x+p.x-drag.px,y=drag.y+p.y-drag.py;o.x=Math.min(200,Math.max(-100,snapEnabled?snap(x):x));o.y=Math.min(200,Math.max(-100,snapEnabled?snap(y):y));scheduleDraw();});
 function endDrag(cancel=false){if(framePending){cancelAnimationFrame(framePending);framePending=0;}if(!drag)return;const d=drag;drag=null;if(["move","resize","rotate"].includes(d.kind)){if(cancel){restore(d.before);return;}const o=selected(),original=d.before.plan.floors.find(f=>f.id===floorId)?.objects.find(item=>item.id===o?.id);if(o&&original&&(o.x!==original.x||o.y!==original.y||o.w!==original.w||o.h!==original.h||o.angle!==original.angle)){try{changed();past.push(d.before);if(past.length>50)past.shift();future=[];}catch(error){restore(d.before);message(error.message);return;}}render();}}
 canvas.addEventListener("pointerup",()=>endDrag());canvas.addEventListener("pointercancel",()=>endDrag(true));
 root.addEventListener("keydown",e=>{
  if(root.classList.contains("venue-focus")&&e.key==="Tab"){
   const items=[...root.querySelectorAll('button:not(:disabled),input:not(:disabled),select:not(:disabled),summary,[tabindex="0"]')].filter(el=>el.getClientRects().length&&!el.closest("[hidden]"));
   const first=items[0],last=items.at(-1);
   if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus();}
   else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus();}
  }
  if(saving||drag)return;
  if(e.key==="Escape"&&root.classList.contains("venue-focus")){e.preventDefault();q('[data-action="focus-workspace"]').click();return;}
  if(e.target.closest("input,select,textarea,[contenteditable]"))return;
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="z"){e.preventDefault();q(e.shiftKey?'[data-action="redo"]':'[data-action="undo"]').click();}
 });
 canvas.addEventListener("keydown",e=>{if(e.key==="Escape"){if(drag)endDrag(true);multi=false;groupIds.clear();q('[data-action="multi"]').setAttribute("aria-pressed","false");setTool("select");render();return;}const target=e.target.closest("[data-object]");if(target&&(e.key==="Enter"||e.key===" ")){e.preventDefault();if(multi){const id=target.dataset.object;if(groupIds.has(id))groupIds.delete(id);else groupIds.add(id);selectedId=[...groupIds].at(-1)||"";}else selectedId=target.dataset.object;seatId="";render();if(seatingMode)q("[data-party]")?.focus();else props.querySelector("input")?.focus();}});
 render();paintSave();paintAlternatives(true);return {getPlan:()=>clone(plan),getAssignments:()=>clone(assignments)};
}
