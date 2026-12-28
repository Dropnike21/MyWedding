// Pure geometry and stable identifiers. Units are meters, angles degrees.
export const CATALOG=Object.freeze({
 round:{label:"Round table",category:"Tables",w:1.5,h:1.5,capacity:8},
 square:{label:"Square table",category:"Tables",w:1.2,h:1.2,capacity:4},
 rectangle:{label:"Rectangular table",category:"Tables",w:1.8,h:.75,capacity:6},
 banquet:{label:"Long banquet table",category:"Tables",w:3,h:.9,capacity:12},
 oval:{label:"Oval table",category:"Tables",w:2.4,h:1.2,capacity:8},
 sweetheart:{label:"Sweetheart table",category:"Tables",w:1.2,h:.6,capacity:2},
 presidential:{label:"Presidential table",category:"Tables",w:4.8,h:.9,capacity:8},
 chair:{label:"Chair",category:"Seating",w:.48,h:.48,capacity:1},
 bench:{label:"Bench",category:"Seating",w:1.8,h:.5,capacity:3},
 wall:{label:"Wall",category:"Architecture",w:4,h:.2},
 door:{label:"Door",category:"Architecture",w:1,h:.15},
 entrance:{label:"Entrance",category:"Architecture",w:2,h:.2},
 window:{label:"Window",category:"Architecture",w:1.5,h:.15},
 column:{label:"Column",category:"Architecture",w:.45,h:.45},
 stairs:{label:"Stairs",category:"Architecture",w:1.5,h:3},
 elevator:{label:"Elevator",category:"Architecture",w:1.6,h:1.6},
 stage:{label:"Stage",category:"Ceremony & reception",w:5,h:2.5},
 arch:{label:"Wedding arch",category:"Ceremony & reception",w:2,h:.6},
 aisle:{label:"Aisle",category:"Ceremony & reception",w:1.5,h:6},
 dance:{label:"Dance floor",category:"Ceremony & reception",w:4,h:4},
 screen:{label:"LED screen",category:"Ceremony & reception",w:3,h:.3},
 dj:{label:"DJ booth",category:"Ceremony & reception",w:1.5,h:.8},
 buffet:{label:"Buffet station",category:"Guest services",w:2.4,h:.8},
 registration:{label:"Registration",category:"Guest services",w:1.5,h:.7},
 gifts:{label:"Gift table",category:"Guest services",w:1.2,h:.6},
 cake:{label:"Cake table",category:"Guest services",w:.9,h:.9},
 booth:{label:"Photo booth",category:"Guest services",w:2,h:2},
 restroom:{label:"Restroom",category:"Guest services",w:2,h:2},
 floral:{label:"Floral stand",category:"Decorations",w:.5,h:.5}
});
export const isTable=type=>CATALOG[type]?.category==="Tables";
export const newId=()=>crypto.randomUUID();
export const clone=value=>structuredClone(value);
const finite=(v,min,max,label)=>{const n=Number(v);if(!Number.isFinite(n)||n<min||n>max)throw Error(label+" must be between "+min+" and "+max+".");return n;};
const integer=(v,min,max,label)=>{const n=finite(v,min,max,label);if(!Number.isInteger(n))throw Error(label+" must be a whole number.");return n;};
const cleanLabel=(v,fallback)=>String(v||fallback).trim().slice(0,80)||fallback;
export function createFloor(name="Ground floor",width=15,height=10,id=newId()){
 return {id,name:cleanLabel(name,"Floor"),width:finite(width,2,100,"Floor width"),height:finite(height,2,100,"Floor length"),objects:[]};
}
export function createPlan(){return {version:1,floors:[createFloor()],presets:[]};}
function defaultSides(type,n){
 if(type==="sweetheart"||type==="presidential")return [n,0,0,0];
 const ends=n>=6?2:0,rest=n-ends;
 return [Math.ceil(rest/2),Math.floor(rest/2),ends/2,ends/2];
}
export function createObject(type,x,y,options={}){
 const spec=CATALOG[type];if(!spec)throw Error("Unknown object type.");
 const base={id:newId(),type,label:spec.label,x,y,w:spec.w,h:spec.h,angle:0,locked:false,chairWidth:.48,chairDepth:.48,seatGap:.12,arrangement:"auto",sides:defaultSides(type,spec.capacity||0),seats:[]};
 return configureObject(base,{capacity:spec.capacity||0,...options});
}
export function configureObject(object,patch={}){
 const next={...clone(object),...patch,id:object.id,type:object.type};
 if(!CATALOG[next.type])throw Error("Unknown object type.");
 next.label=cleanLabel(next.label,CATALOG[next.type].label);
 next.w=finite(next.w,.05,100,"Width");next.h=finite(next.h,.05,100,"Length");
 if(next.type==="round"||next.type==="square")next.h=next.w;
 next.x=finite(next.x,-100,200,"X");next.y=finite(next.y,-100,200,"Y");
 next.angle=((finite(next.angle,-3600,3600,"Rotation")%360)+360)%360;
 next.chairWidth=finite(next.chairWidth,.2,1.5,"Chair width");
 next.chairDepth=finite(next.chairDepth,.2,1.5,"Chair depth");
 next.seatGap=finite(next.seatGap,0,2,"Table clearance");
 next.arrangement=next.arrangement==="sides"&&isTable(next.type)&&!["round","oval"].includes(next.type)?"sides":"auto";
 const max=CATALOG[next.type].capacity===undefined?0:next.type==="chair"?1:100;
 let capacity=integer(patch.capacity??next.seats.length,0,max,"Seat count");
 if(next.arrangement==="sides"){
  if(!Array.isArray(next.sides)||next.sides.length!==4)throw Error("Specify four chair counts.");
  next.sides=next.sides.map(n=>integer(n,0,100,"Side count"));capacity=integer(next.sides.reduce((a,b)=>a+b,0),0,max,"Seat count");
 }else next.sides=defaultSides(next.type,capacity);
 // Existing seat IDs stay attached to the same ordinal on resize/rotation.
 const seats=object.seats||[];
 next.seats=Array.from({length:capacity},(_,i)=>({id:seats[i]?.id||newId(),number:i+1}));
 delete next.capacity;
 return next;
}
export function duplicateObject(object,x=object.x+.5,y=object.y+.5){
 return configureObject({...clone(object),id:newId(),label:object.label+" copy",x,y,seats:[]},{capacity:object.seats.length});
}
export function seatPositions(o){
 const n=o.seats.length;if(!n)return [];
 const out=[],offset=o.seatGap+o.chairDepth/2;
 const put=(x,y,angle)=>{const seat=o.seats[out.length];if(seat)out.push({...seat,x,y,angle});};
 if(!isTable(o.type)){
  for(let i=0;i<n;i++)put((i+.5)*o.w/n-o.w/2,0,0);
 }else if(["round","oval"].includes(o.type)){
  for(let i=0;i<n;i++){const a=i*2*Math.PI/n-Math.PI/2;put(Math.cos(a)*(o.w/2+offset),Math.sin(a)*(o.h/2+offset),a*180/Math.PI+90);}
 }else{
  const sides=o.arrangement==="sides"?o.sides:defaultSides(o.type,n);
  sides.forEach((count,side)=>{
   for(let i=0;i<count;i++){
    const t=(i+.5)/count-.5;
    if(side===0)put(t*o.w,-o.h/2-offset,0);
    if(side===1)put(t*o.w,o.h/2+offset,180);
    if(side===2)put(-o.w/2-offset,t*o.h,-90);
    if(side===3)put(o.w/2+offset,t*o.h,90);
   }
  });
 }
 return out;
}
export function snap(value,step=.1){return Math.round(value/step)*step;}
export function inventory(plan){
 const groups=new Map();
 for(const f of plan.floors)for(const o of f.objects){
  const key=[o.type,o.w,o.h,o.seats.length].join(":");
  if(!groups.has(key))groups.set(key,{label:CATALOG[o.type].label,w:o.w,h:o.h,capacity:o.seats.length,quantity:0});
  groups.get(key).quantity++;
 }
 return [...groups.values()];
}
export function seatWarnings(o){
 const seats=seatPositions(o);
 for(let i=0;i<seats.length;i++)for(let j=i+1;j<seats.length;j++){
  if(Math.hypot(seats[i].x-seats[j].x,seats[i].y-seats[j].y)<o.chairWidth-.001)return ["Chairs may be too close. Check supplier furniture and clearances."];
 }
 return [];
}
export function validatePlan(raw){
 if(raw?.version!==1||!Array.isArray(raw.floors)||raw.floors.length<1||raw.floors.length>12)throw Error("Invalid venue plan.");
 const ids=new Set();const id=v=>{if(typeof v!=="string"||!v||v.length>100||ids.has(v))throw Error("Invalid or duplicate ID.");ids.add(v);return v;};
 const result={version:1,presets:[],floors:raw.floors.map(f=>{
  const floor=createFloor(f.name,f.width,f.height,id(f.id));
  if(!Array.isArray(f.objects)||f.objects.length>500)throw Error("Too many objects.");
  floor.objects=f.objects.map(o=>{
   if(!CATALOG[o.type]||!Array.isArray(o.seats)||o.seats.length>100)throw Error("Invalid object.");
   const base=createObject(o.type,o.x,o.y);
   base.id=id(o.id);base.seats=o.seats.map((s,i)=>({id:id(s.id),number:i+1}));
   const patch={label:o.label,w:o.w,h:o.h,angle:o.angle,locked:o.locked===true,chairWidth:o.chairWidth,chairDepth:o.chairDepth,seatGap:o.seatGap,arrangement:o.arrangement,sides:o.sides,capacity:base.seats.length};
   const result=configureObject(base,patch);
   if(result.seats.length!==base.seats.length)throw Error("Seat arrangement does not match capacity.");
   return result;
  });
  if(f.reference!=null)floor.reference=validateReference(f.reference);
  return floor;
 })};
 validateReferenceBudget(result);
 if(raw.presets!==undefined&&!Array.isArray(raw.presets))throw Error("Invalid furniture presets.");
 if((raw.presets||[]).length>50)throw Error("Too many furniture presets.");
 result.presets=(raw.presets||[]).map(p=>({id:id(p.id),name:cleanLabel(p.name,"Furniture preset"),spec:normalizePreset(p.spec)}));
 return result;
}

// Assignment primitives for the future approved seating model. They never
// mutate live guest records. A party can occupy several numbered seats.
export function seatCatalog(plan){
 const result=new Map();
 for(const floor of plan.floors)for(const object of floor.objects)for(const seat of object.seats){
  if(result.has(seat.id))throw Error("Duplicate seat ID.");
  result.set(seat.id,{floorId:floor.id,objectId:object.id,number:seat.number});
 }
 return result;
}
export function validateAssignments(plan,assignments,guests){
 const catalog=seatCatalog(plan),parties=new Map(guests.filter(g=>!g.archived).map(g=>[g.id,g])),used=new Set(),counts=new Map();
 for(const a of assignments){
  if(!catalog.has(a.seatId))throw Error("An assigned seat is missing from this layout.");
  if(used.has(a.seatId))throw Error("Seat is already assigned.");
  const guest=parties.get(a.guestId);
  if(!guest)throw Error("Guest is unavailable.");
  used.add(a.seatId);
  const count=(counts.get(a.guestId)||0)+1;
  if(count>Math.max(0,Number(guest.seats)||0))throw Error("Assignment exceeds the party's reserved seats.");
  counts.set(a.guestId,count);
 }
 return true;
}
export function assignSeats(plan,assignments,guests,guestId,seatIds){
 const next=[...assignments.map(a=>({...a})),...seatIds.map(seatId=>({guestId,seatId}))];
 validateAssignments(plan,next,guests);return next;
}
export function availableSeats(plan,assignments,objectId){
 const occupied=new Set(assignments.map(a=>a.seatId));
 return [...seatCatalog(plan)].filter(([id,s])=>s.objectId===objectId&&!occupied.has(id)).map(([id,s])=>({id,...s}));
}

export function validateDraftAssignments(plan,raw){
 if(!Array.isArray(raw)||raw.length>2000)throw Error("Invalid draft assignments.");
 const catalog=seatCatalog(plan),used=new Set();
 return raw.map(a=>{
  if(typeof a?.guestId!=="string"||!a.guestId||a.guestId.length>160||!catalog.has(a.seatId))throw Error("Invalid or missing assigned seat. Release occupied chairs before removing them.");
  if(used.has(a.seatId))throw Error("Seat is already assigned.");
  used.add(a.seatId);return {seatId:a.seatId,guestId:a.guestId};
 });
}
export function draftAssign(plan,assignments,guests,guestId,seatIds){
 const guest=guests.find(g=>g.id===guestId&&!g.archived);
 if(!guest)throw Error("Select an available guest party.");
 const next=validateDraftAssignments(plan,[...assignments,...seatIds.map(seatId=>({guestId,seatId}))]);
 if(next.filter(a=>a.guestId===guestId).length>Math.max(0,Number(guest.seats)||0))throw Error("Assignment exceeds the party's reserved seats.");
 return next;
}
export function draftSeatingSummary(plan,assignments,guests){
 const active=guests.filter(g=>!g.archived),counts=new Map();
 for(const a of assignments)counts.set(a.guestId,(counts.get(a.guestId)||0)+1);
 return {capacity:seatCatalog(plan).size,assigned:assignments.length,parties:active.map(g=>({id:g.id,name:g.name,side:g.side,rsvp:g.rsvp,reserved:Math.max(0,Number(g.seats)||0),confirmed:g.rsvp==="Yes"?Math.min(Math.max(0,Number(g.seats)||0),Math.max(0,Number(g.confirmed)||0)):0,assigned:counts.get(g.id)||0})),unavailable:assignments.filter(a=>!active.some(g=>g.id===a.guestId)).length};
}

// All displays derive names and floor locations from stable IDs, not cached
// labels. Changing a label or moving a table cannot break a seat assignment.
export function guestSeatLocations(plan,assignments,guestId){
 const ids=new Set(assignments.filter(a=>a.guestId===guestId).map(a=>a.seatId));
 return plan.floors.flatMap(f=>f.objects.map(o=>({
  floorId:f.id,floorName:f.name,objectId:o.id,objectName:o.label,
  seats:o.seats.filter(s=>ids.has(s.id)).map(s=>s.number)
 })).filter(o=>o.seats.length));
}
export function replaceGuestObjectSeats(plan,assignments,guests,guestId,objectId,seatIds){
 const catalog=seatCatalog(plan);
 if(!Array.isArray(seatIds)||seatIds.some(id=>catalog.get(id)?.objectId!==objectId))throw Error("Select seats from this object only.");
 const remaining=assignments.filter(a=>!(a.guestId===guestId&&catalog.get(a.seatId)?.objectId===objectId));
 if(!seatIds.length)return validateDraftAssignments(plan,remaining);
 return draftAssign(plan,remaining,guests,guestId,seatIds);
}
export function previewLegacySeating(plan,assignments,guests,tables){
 const key=v=>String(v||"").trim().toLowerCase();
 const legacy=tables.filter(t=>!t.archived),objects=plan.floors.flatMap(f=>f.objects.filter(o=>isTable(o.type)));
 let next=validateDraftAssignments(plan,assignments);
 const rows=[];
 for(const g of guests.filter(g=>!g.archived&&key(g.table))){
  const row={guestId:g.id,name:g.name||"Unnamed party",table:g.table,reserved:Math.max(0,Number(g.seats)||0),status:"Review",reason:""};
  const old=legacy.filter(t=>key(t.name)===key(g.table)),matches=objects.filter(o=>key(o.label)===key(g.table));
  if(next.some(a=>a.guestId===g.id))row.reason="Already has draft seating; not overwritten.";
  else if(g.rsvp==="No")row.reason="Declined party; review before allocating seats.";
  else if(old.length!==1)row.reason=old.length?"Ambiguous legacy table name.":"Legacy table not found.";
  else if(matches.length!==1)row.reason=matches.length?"Multiple matching venue tables.":"No matching venue table.";
  else if(!Number.isInteger(row.reserved)||row.reserved<1)row.reason="Invalid reservation.";
  else{
   const free=availableSeats(plan,next,matches[0].id);
   if(free.length<row.reserved)row.reason="Insufficient free seats; no partial allocation.";
   else{next=draftAssign(plan,next,guests,g.id,free.slice(0,row.reserved).map(s=>s.id));row.status="Ready";row.reason="Allocate "+row.reserved+" free seats."; }
  }
  rows.push(row);
 }
 return {rows,assignments:next,added:next.length-assignments.length};
}

export function segmentMeasure(a,b){
 const x=finite(a.x,-100,200,"Start X"),y=finite(a.y,-100,200,"Start Y"),ex=finite(b.x,-100,200,"End X"),ey=finite(b.y,-100,200,"End Y");
 return {x:(x+ex)/2,y:(y+ey)/2,length:Math.hypot(ex-x,ey-y),angle:Math.atan2(ey-y,ex-x)*180/Math.PI};
}
export function wallFromPoints(a,b,thickness=.2){
 const s=segmentMeasure(a,b);
 if(s.length<.1)throw Error("Draw a wall at least 10 cm long.");
 return createObject("wall",s.x,s.y,{w:s.length,h:thickness,angle:s.angle});
}
function normalizePreset(spec){
 if(!spec||!CATALOG[spec.type])throw Error("Invalid furniture preset.");
 const o=createObject(spec.type,0,0,{w:spec.w,h:spec.h,angle:spec.angle,chairWidth:spec.chairWidth,chairDepth:spec.chairDepth,seatGap:spec.seatGap,arrangement:spec.arrangement,sides:spec.sides,capacity:spec.capacity});
 return {type:o.type,w:o.w,h:o.h,angle:o.angle,chairWidth:o.chairWidth,chairDepth:o.chairDepth,seatGap:o.seatGap,arrangement:o.arrangement,sides:o.sides,capacity:o.seats.length};
}
export function createPreset(o,name){
 return {id:newId(),name:cleanLabel(name,o.label),spec:normalizePreset({...o,capacity:o.seats.length})};
}
export function instantiatePreset(p,x,y){
 const spec=normalizePreset(p.spec);
 return createObject(spec.type,x,y,{...spec,label:p.name,locked:false});
}
export function moveObjectToFloor(plan,objectId,targetFloorId){
 const source=plan.floors.find(f=>f.objects.some(o=>o.id===objectId)),target=plan.floors.find(f=>f.id===targetFloorId);
 if(!source||!target)throw Error("Floor or object not found.");
 const object=source.objects.find(o=>o.id===objectId);
 if(source===target)return;
 if(object.locked)throw Error("Unlock the object before moving floors.");
 if(target.objects.length>=500)throw Error("Target floor is full.");
 source.objects=source.objects.filter(o=>o.id!==objectId);
 target.objects.push({...object,x:Math.max(0,Math.min(target.width,object.x)),y:Math.max(0,Math.min(target.height,object.y))});
}

// Canvas handles use world-space coordinates, then convert to the object's
// local axes. A resize changes dimensions, never capacity or seat identities.
export function resizeFromHandle(o,point,step=0){
 if(o.locked)throw Error("Unlock before resizing.");
 const a=o.angle*Math.PI/180,dx=point.x-o.x,dy=point.y-o.y;
 const localX=dx*Math.cos(a)+dy*Math.sin(a),localY=-dx*Math.sin(a)+dy*Math.cos(a);
 const size=v=>Math.max(.05,Math.min(100,step?snap(v,step):v));
 return configureObject(o,{w:size(2*Math.abs(localX)),h:size(2*Math.abs(localY))});
}
export function rotateFromHandle(o,point,step=0){
 if(o.locked)throw Error("Unlock before rotating.");
 const angle=Math.atan2(point.y-o.y,point.x-o.x)*180/Math.PI+90;
 return configureObject(o,{angle:step?snap(angle,step):angle});
}
export function alignObjects(floor,ids,axis,distribute=false){
 if(!["x","y"].includes(axis))throw Error("Invalid alignment axis.");
 const objects=floor.objects.filter(o=>ids.includes(o.id));
 if(objects.length<(distribute?3:2))throw Error(distribute?"Select at least three objects.":"Select at least two objects.");
 if(objects.some(o=>o.locked))throw Error("Unlock all selected objects first.");
 if(distribute){
  const ordered=[...objects].sort((a,b)=>a[axis]-b[axis]),first=ordered[0][axis],last=ordered.at(-1)[axis];
  ordered.forEach((o,i)=>{o[axis]=first+(last-first)*i/(ordered.length-1);});
 }else{
  const center=objects.reduce((sum,o)=>sum+o[axis],0)/objects.length;
  objects.forEach(o=>{o[axis]=center;});
 }
}
// Conservative top-down footprint, including chair extents. Ellipses and
// curved objects use enclosing rectangles, so warnings require review.
export function objectFootprint(o){
 let hx=o.w/2,hy=o.h/2;
 if(isTable(o.type))for(const s of seatPositions(o)){
  const a=s.angle*Math.PI/180,c=Math.abs(Math.cos(a)),d=Math.abs(Math.sin(a));
  hx=Math.max(hx,Math.abs(s.x)+c*o.chairWidth/2+d*o.chairDepth/2);
  hy=Math.max(hy,Math.abs(s.y)+d*o.chairWidth/2+c*o.chairDepth/2);
 }
 const a=o.angle*Math.PI/180,u={x:Math.cos(a),y:Math.sin(a)},v={x:-Math.sin(a),y:Math.cos(a)};
 return {id:o.id,x:o.x,y:o.y,hx,hy,u,v,ex:Math.abs(u.x)*hx+Math.abs(v.x)*hy,ey:Math.abs(u.y)*hx+Math.abs(v.y)*hy};
}
export function footprintsOverlap(a,b){
 const dx=b.x-a.x,dy=b.y-a.y;
 if(Math.abs(dx)>=a.ex+b.ex-.001||Math.abs(dy)>=a.ey+b.ey-.001)return false;
 const dot=(p,q)=>p.x*q.x+p.y*q.y;
 for(const axis of [a.u,a.v,b.u,b.v]){
  const distance=Math.abs(dx*axis.x+dy*axis.y);
  const radius=a.hx*Math.abs(dot(a.u,axis))+a.hy*Math.abs(dot(a.v,axis))+b.hx*Math.abs(dot(b.u,axis))+b.hy*Math.abs(dot(b.v,axis));
  if(distance>=radius-.001)return false;
 }
 return true;
}
export function layoutWarnings(floor){
 const ignored=new Set(["door","entrance","window","aisle","dance"]);
 const physical=floor.objects.filter(o=>!ignored.has(o.type)).map(o=>({object:o,box:objectFootprint(o)}));
 const warnings=[];
 for(let i=0;i<physical.length;i++){
  const {object:o,box:a}=physical[i];
  if(o.type!=="wall"&&(a.x-a.ex<-.001||a.y-a.ey<-.001||a.x+a.ex>floor.width+.001||a.y+a.ey>floor.height+.001))warnings.push({kind:"boundary",ids:[o.id],message:o.label+" may extend outside the floor."});
  for(let j=i+1;j<physical.length;j++){
   const {object:p,box:b}=physical[j];
   if(o.type==="wall"&&p.type==="wall")continue;
   if(footprintsOverlap(a,b))warnings.push({kind:"overlap",ids:[o.id,p.id],message:o.label+" / "+p.label+" — possible overlap."});
   if(warnings.length>=200)return {warnings,truncated:true};
  }
 }
 return {warnings,truncated:false};
}

// Raster tracing references are private, bounded and self-contained. Never
// accept remote URLs, SVG, HTML or other active content from imported drafts.
export const REFERENCE_LIMIT=110000;
export const REFERENCE_TOTAL_LIMIT=220000;
export function validateReference(raw){
 if(!raw||typeof raw.data!=="string"||raw.data.length>REFERENCE_LIMIT||!/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]*={0,2}$/.test(raw.data))throw Error("Invalid or oversized JPEG tracing reference.");
 const pixelWidth=integer(raw.pixelWidth,1,2000,"Image pixel width"),pixelHeight=integer(raw.pixelHeight,1,2000,"Image pixel height");
 const width=finite(raw.width,.05,200,"Reference width");
 finite(width*pixelHeight/pixelWidth,.05,200,"Reference height");
 return {data:raw.data,pixelWidth,pixelHeight,width,x:finite(raw.x,-200,200,"Reference X"),y:finite(raw.y,-200,200,"Reference Y"),opacity:finite(raw.opacity,.1,1,"Reference opacity"),visible:raw.visible!==false,calibrated:raw.calibrated===true};
}
export function validateReferenceBudget(plan){
 const total=plan.floors.reduce((n,f)=>n+(f.reference?.data.length||0),0);
 if(total>REFERENCE_TOTAL_LIMIT)throw Error("Reference images exceed the draft image budget. Remove another floor reference first.");
 return true;
}
export function referenceHeight(r){return r.width*r.pixelHeight/r.pixelWidth;}
export function fitReference(floor,image){
 const width=Math.min(floor.width,floor.height*image.pixelWidth/image.pixelHeight);
 return validateReference({...image,width,x:(floor.width-width)/2,y:(floor.height-width*image.pixelHeight/image.pixelWidth)/2,opacity:.45,visible:true,calibrated:false});
}
export function calibrateReference(reference,a,b,meters){
 const r=validateReference(reference),height=referenceHeight(r);
 for(const p of [a,b])if(!Number.isFinite(p.x)||!Number.isFinite(p.y)||p.x<r.x-.0001||p.y<r.y-.0001||p.x>r.x+r.width+.0001||p.y>r.y+height+.0001)throw Error("Choose two points on the visible reference image.");
 const current=Math.hypot(b.x-a.x,b.y-a.y);
 if(current<.05)throw Error("Choose points at least 5 cm apart on the current reference.");
 const factor=finite(meters,.05,200,"Known distance")/current;
 // Keep the first point fixed; do not scale the actual floor or objects.
 return validateReference({...r,width:r.width*factor,x:a.x+(r.x-a.x)*factor,y:a.y+(r.y-a.y)*factor,calibrated:true});
}
