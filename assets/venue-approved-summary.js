import {validatePlan,validateDraftAssignments,seatCatalog} from "./venue-model.js?v=7";
const count=v=>Number.isFinite(Number(v))?Math.max(0,Math.trunc(Number(v))):0;
export function approvedSeating(snapshot,records){
 if(!Number.isSafeInteger(snapshot?.revision)||snapshot.revision<1)throw Error("Invalid approved layout revision.");
 const plan=validatePlan(snapshot.plan),assignments=validateDraftAssignments(plan,snapshot.assignments);
 const catalog=seatCatalog(plan),groups=new Map(),locations=new Map(),byGuest=new Map();
 const active=records.filter(g=>!g.archived&&!g.cleared),guests=new Map(active.map(g=>[g.id,g]));
 for(const floor of plan.floors)for(const object of floor.objects)if(object.seats.length){
  groups.set(object.id,{id:object.id,floorId:floor.id,floorName:floor.name,name:object.label,capacity:object.seats.length,assigned:0,unavailable:0,declined:0,confirmed:0,checkedIn:0,partyLevelOnly:false});
 }
 for(const a of assignments){
  const s=catalog.get(a.seatId),group=groups.get(s.objectId),g=guests.get(a.guestId);
  group.assigned++;if(!g)group.unavailable++;else if(g.rsvp==="No")group.declined++;
  if(!byGuest.has(a.guestId))byGuest.set(a.guestId,[]);
  byGuest.get(a.guestId).push(s);
 }
 let confirmed=0,checkedIn=0,unassigned=0,checkInMismatch=0,dietary=0,splitParties=0,excess=0;
 for(const g of active){
  const reserved=count(g.seats),yes=g.rsvp==="Yes"?Math.min(reserved,count(g.confirmed)):0,present=count(g.checkedIn),seats=byGuest.get(g.id)||[];
  confirmed+=yes;checkedIn+=present;unassigned+=Math.max(0,yes-seats.length);excess+=Math.max(0,seats.length-reserved);
  if(present>yes)checkInMismatch++;if(yes&&String(g.dietary||"").trim())dietary++;
  const byObject=new Map();
  for(const s of seats){if(!byObject.has(s.objectId))byObject.set(s.objectId,[]);byObject.get(s.objectId).push(s.number);}
  const where=[...byObject].map(([id,numbers])=>{const group=groups.get(id);return {floorId:group.floorId,floorName:group.floorName,objectId:id,objectName:group.name,seats:numbers.sort((a,b)=>a-b)};});
  locations.set(g.id,where);
  if(where.length>1)splitParties++;
  for(const location of where){
   const group=groups.get(location.objectId);
   // Never guess individual attendance. A split or partially seated party
   // contributes to party totals, not a fabricated per-table attendance count.
   if(where.length>1||yes>seats.length||present>seats.length){group.partyLevelOnly=true;continue;}
   group.confirmed+=yes;group.checkedIn+=present;
  }
 }
 const rows=[...groups.values()].map(g=>({...g,free:g.capacity-g.assigned,confirmed:g.partyLevelOnly?null:g.confirmed,checkedIn:g.partyLevelOnly?null:g.checkedIn}));
 return {revision:snapshot.revision,groups:rows,locations,confirmed,checkedIn,unassigned,checkInMismatch,dietary,splitParties,excess,capacity:catalog.size,assigned:assignments.length,unavailable:rows.reduce((n,g)=>n+g.unavailable,0),declined:rows.reduce((n,g)=>n+g.declined,0)};
}
export function seatLocationLabel(projection,guestId){
 const locations=projection.locations.get(guestId)||[];
 return locations.map(x=>x.floorName+" / "+x.objectName+" · Seats "+x.seats.join(", ")).join(" | ")||"Unassigned";
}
