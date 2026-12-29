// Manual attendance is an absolute count. Reject stale edits instead of
// adding two coordinators' counts or silently replacing a newer value.
export function verifyCheckInWrite(prior,current,patch){
 const conflict=()=>{const e=new Error("Guest attendance changed on another device. Review the latest guest record before saving again.");e.code="attendance-conflict";throw e;};
 if(!prior){if(current)conflict();}
 else{
  if(!current||current.archived||current.cleared)conflict();
  for(const key of ["checkedIn","seats","confirmed","rsvp"]){
   const normalize=v=>key==="rsvp"?String(v||"Pending"):Number(v??0);
   if(normalize(prior[key])!==normalize(current[key]))conflict();
  }
 }
 const merged={...current,...patch},present=Number(merged.checkedIn??0),confirmed=Number(merged.confirmed??0),reserved=Number(merged.seats??0);
 if(!Number.isInteger(present)||present<0||!Number.isInteger(confirmed)||!Number.isInteger(reserved)||present>confirmed||confirmed>reserved||(present>0&&merged.rsvp!=="Yes")){
  const e=new Error("Check-in count must not exceed the current confirmed reservation.");e.code="attendance-invalid";throw e;
 }
}
