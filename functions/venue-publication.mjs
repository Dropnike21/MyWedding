import {createHash} from "node:crypto";
import {CATALOG,validatePlan,validateDraftAssignments,seatCatalog} from "./venue-model.mjs";

const hash=value=>createHash("sha256").update(JSON.stringify(value)).digest("hex");
const integer=(n,min,max)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
const bytes=s=>Buffer.byteLength(s,"utf8");
export function reviewPublication(draft,current,records){
 if(!draft||!integer(draft.revision,1,Number.MAX_SAFE_INTEGER)||typeof draft.geometry!=="string"||typeof draft.assignments!=="string"||bytes(draft.geometry)>350000||bytes(draft.assignments)>100000)throw Error("Save a valid working draft before approval.");
 const raw=JSON.parse(draft.geometry);
 for(const floor of raw?.floors||[])for(const object of floor?.objects||[])if(!Object.hasOwn(CATALOG,object.type))throw Error("Unknown venue object type.");
 for(const preset of raw?.presets||[])if(!Object.hasOwn(CATALOG,preset?.spec?.type))throw Error("Unknown furniture preset type.");
 const plan=validatePlan(raw),assignments=validateDraftAssignments(plan,JSON.parse(draft.assignments));
 const revision=current?.revision??0;
 if(!integer(revision,0,Number.MAX_SAFE_INTEGER-1))throw Error("Invalid approved layout revision.");
 if(!Array.isArray(records)||records.length>1000)throw Error("Guest count exceeds the publication review limit.");
 const guests=records.filter(g=>!g.archived&&!g.cleared).map(g=>({id:g.id,name:String(g.name||"Unnamed party").slice(0,160),seats:Number(g.seats),confirmed:Number(g.confirmed??0),rsvp:String(g.rsvp||"Pending"),table:String(g.table||"").trim()})).sort((a,b)=>a.id.localeCompare(b.id));
 const parties=new Map(guests.map(g=>[g.id,g])),counts=new Map(),issues=[];
 const issue=(severity,code,guest,message)=>issues.push({severity,code,guestId:guest?.id||"",name:guest?.name||"Unavailable party",message});
 for(const a of assignments){
  const g=parties.get(a.guestId);
  if(!g){issue("block","unavailable",null,"An assigned seat belongs to an archived or unavailable guest.");continue;}
  counts.set(g.id,(counts.get(g.id)||0)+1);
 }
 let confirmed=0,unassignedConfirmed=0;
 for(const g of guests){
  const count=counts.get(g.id)||0;
  if(!integer(g.seats,0,1000)||!integer(g.confirmed,0,g.seats)||!["Yes","No","Pending","Maybe"].includes(g.rsvp)){issue("block","guest-data",g,"Review reservation or RSVP values in the Guest List.");continue;}
  const required=g.rsvp==="Yes"?g.confirmed:0;
  confirmed+=required;unassignedConfirmed+=Math.max(0,required-count);
  if(count>g.seats)issue("block","over-reservation",g,"Assigned seats exceed the reserved party size.");
  if(count<required)issue("block","confirmed-missing",g,(required-count)+" confirmed seat(s) still need assignment.");
  if(revision===0&&g.table&&g.rsvp!=="No"){
   const legacyRequired=g.rsvp==="Yes"&&g.confirmed>0?g.confirmed:g.seats;
   if(count<legacyRequired)issue("block","legacy-missing",g,"Existing table assignment has not been fully migrated or reviewed.");
  }
  if(g.rsvp==="No"&&count)issue("warning","declined",g,"Declined party still occupies "+count+" seat(s).");
  else if(g.rsvp==="Yes"&&count>required)issue("warning","extra-reserved",g,(count-required)+" assigned seat(s) exceed current confirmation.");
  else if(g.rsvp!=="Yes"&&g.rsvp!=="No"&&count<g.seats)issue("warning","pending-unassigned",g,(g.seats-count)+" reserved seat(s) remain unassigned.");
 }
 const geometry=JSON.stringify(plan),seating=JSON.stringify(assignments);
 if(bytes(geometry)>350000||bytes(seating)>100000)throw Error("Validated layout exceeds the publication storage limit.");
 const blocks=issues.filter(i=>i.severity==="block"),warnings=issues.filter(i=>i.severity==="warning");
 const review={draftRevision:draft.revision,approvedRevision:revision,token:hash([draft.revision,revision,draft.geometry,draft.assignments,guests]),canPublish:blocks.length===0,blockCount:blocks.length,warningCount:warnings.length,issues:[...blocks,...warnings].slice(0,100),summary:{floors:plan.floors.length,capacity:seatCatalog(plan).size,assigned:assignments.length,confirmed,unassignedConfirmed}};
 return {review,geometry,assignments:seating};
}
export function assertPublicationReview(result,token,draftRevision){
 if(result.review.token!==token||result.review.draftRevision!==draftRevision)throw Error("The draft, approved layout or guest records changed. Review again before publishing.");
 if(!result.review.canPublish)throw Error("Resolve the blocking seating issues before approval.");
}
