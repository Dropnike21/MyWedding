import { guestAccessConfig } from "./guest-config.js?v=20261119-guestdetails1";
import { getGuestClient, callGuestFunction } from "./firebase-services.js?v=20261119-guestdetails1";
import { start as startPublicWedding } from "./public-wedding.js?v=20261225-visual1";
import {startMedia,GUIDE_SLOTS} from "./wedding-media.js?v=20261227-media1";

const CODE_PATTERN=/^[A-HJ-NP-Z2-9]{8}$/;
const normalize=value=>String(value||"").toUpperCase().replace(/[^A-Z0-9]/g,"").slice(0,8);
const code=normalize(location.hash.slice(1));
const party=document.getElementById("guest-details-party");
const status=document.getElementById("guest-details-status");
const seatsNode=document.getElementById("details-seats");
const messenger=document.getElementById("guest-messenger-confirmation");
const form=document.getElementById("guest-details-rsvp-form");
const seatWrap=document.getElementById("guest-details-seats-wrap");
const seatSelect=document.getElementById("guest-details-seat-select");
const rsvpStatus=document.getElementById("guest-details-rsvp-status");
const cameraLink=document.getElementById("guest-details-camera-link");
const deadlineNotice=document.getElementById("guest-rsvp-deadline-notice");
const guideNav=document.getElementById("guest-guide-nav");
// Buttons scroll within the page without changing the private invitation
// fragment. Refreshing after a section jump still verifies the original code.
guideNav?.addEventListener("click",event=>{
  const button=event.target.closest("[data-guide-section]");
  if(!button)return;
  const section=document.getElementById(button.dataset.guideSection);
  if(!section)return;
  section.focus({preventScroll:true});
  section.scrollIntoView({block:"start",behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth"});
});
let published=window.WEDDING_PUBLIC_DETAILS||{};
let invitation=null;
let authApi=null;

function formatDate(value){
  if(!/^20\d{2}-\d{2}-\d{2}$/.test(String(value||"")))return "Date to be confirmed";
  const date=new Date(value+"T00:00:00+08:00");
  return new Intl.DateTimeFormat("en-PH",{timeZone:"Asia/Manila",month:"long",day:"numeric",year:"numeric"}).format(date);
}
function text(id,value){
  const node=document.getElementById(id);
  if(node)node.textContent=value;
}
function renderGuide(){
  const grid=document.getElementById("guest-guide-grid");
  const empty=document.getElementById("guest-guide-empty");
  if(!grid||!empty)return;
  const guide=published.guestGuide||{};
  const sections=[
    ["attire","Dress code / attire"],["whatToWear","What to wear"],["whatToBring","What to bring"],
    ["preparation","Things to prepare"],["arrival","Arrival"],["venueInstructions","Venue instructions"],
    ["transportParking","Parking / transport"],["reminders","Important reminders"],["contact","Who to contact"]
  ];
  grid.replaceChildren();
  for(const [key,label] of sections){
    const value=String(guide[key]||"").trim();
    if(!value)continue;
    const card=document.createElement("article");
    const heading=document.createElement("span");
    const copy=document.createElement("p");
    heading.textContent=label;copy.textContent=value;card.append(heading,copy);grid.appendChild(card);
  }
  empty.hidden=Boolean(grid.children.length)||document.getElementById("guest-visual-guide")?.hidden===false;
}
function deadlinePassed(deadline, now=Date.now()){
  return /^20\d{2}-\d{2}-\d{2}$/.test(deadline||"")&&new Date(now+8*3600000).toISOString().slice(0,10)>deadline;
}
function configureConfirmation(){
  const mode=String(published.rsvpMode||"Both");
  messenger.hidden=!invitation||mode==="Website only";
  form.hidden=!invitation||mode==="Messenger only"||deadlinePassed(published.rsvpDeadline);
  if(deadlineNotice){deadlineNotice.hidden=!invitation||!published.rsvpDeadline;deadlineNotice.textContent=deadlinePassed(published.rsvpDeadline)?"RSVP deadline has passed. Contact the couple directly if your plans change.":"Please respond by "+formatDate(published.rsvpDeadline)+" (Philippine time).";}
  const current=document.getElementById("guest-current-attendance");if(current)current.hidden=!invitation;
}
function renderPublic(){
  text("details-date",formatDate(published.date)+(published.date&&published.dateTentative?" (tentative)":""));
  text("details-ceremony",String(published.ceremony||"Ceremony to be confirmed"));
  text("details-venue",String(published.venueName||"Venue to be confirmed")+(published.venueName&&published.venueTentative?" (tentative)":""));
  text("details-city",String(published.city||"Location to be confirmed"));
  text("details-rsvp-deadline",published.rsvpDeadline?formatDate(published.rsvpDeadline):"To be confirmed");
  renderGuide();
  configureConfirmation();
}
function renderInvitation(){
  if(!invitation)return;
  party.textContent="For: "+(invitation.partyLabel||"our invited guest");
  const seats=Math.max(1,Number(invitation.invitedSeats||1));
  seatsNode.textContent=seats+" seat"+(seats===1?"":"s");
  const options=Array.from({length:seats},(_,i)=>{
    const option=document.createElement("option");
    option.value=String(i+1);
    option.textContent=String(i+1);
    return option;
  });
  seatSelect.replaceChildren(...options);
  const current=String(invitation.rsvp||"Pending");
  form.querySelectorAll('input[name="rsvp"]').forEach(input=>input.checked=input.value===current);
  const yes=current==="Yes";
  seatWrap.hidden=!yes;
  if(yes)seatSelect.value=String(Math.min(seats,Math.max(1,Number(invitation.confirmedSeats||seats))));
  text("guest-current-attendance",current==="Pending"?"Attendance not yet confirmed":current==="Yes"?"Current attendance: "+seatSelect.value+" of "+seats+" attending.":"Current attendance: "+current+".");
  rsvpStatus.textContent=current==="Pending"?"":current==="Yes"
    ?"Current attendance: "+seatSelect.value+" of "+seats+" attending."
    :"Current attendance: "+current+".";
}
async function authTools(){
  if(authApi)return authApi;
  authApi=await import("https://www.gstatic.com/firebasejs/13.1.0/firebase-auth.js");
  return authApi;
}
async function guestUser(){
  const {auth}=getGuestClient();
  const tools=await authTools();
  await tools.setPersistence(auth,tools.browserLocalPersistence);
  if(!auth.currentUser)await tools.signInAnonymously(auth);
  return auth.currentUser;
}
async function loadInvitation(){
  if(!CODE_PATTERN.test(code)){
    status.textContent="This guest-details link is invalid.";
    form.hidden=true;messenger.hidden=true;
    return;
  }
  cameraLink.href="./index.html#camera/"+code;
  await guestUser();
  const response=await callGuestFunction("getInvitationDetails")({code});
  invitation=response.data||{};
  cameraLink.hidden=false;
  if(guideNav)guideNav.hidden=false;
  startMedia(GUIDE_SLOTS);
  renderInvitation();
  configureConfirmation();
  status.textContent="Your invitation is ready.";
}
form?.addEventListener("change",event=>{
  if(event.target?.name!=="rsvp")return;
  seatWrap.hidden=event.target.value!=="Yes";
});
form?.addEventListener("submit",async event=>{
  event.preventDefault();
  if(!invitation||!CODE_PATTERN.test(code)||published.rsvpMode==="Messenger only"||deadlinePassed(published.rsvpDeadline))return;
  const selected=form.querySelector('input[name="rsvp"]:checked')?.value;
  if(!selected){rsvpStatus.textContent="Choose Yes, Maybe, or No.";return}
  const maxSeats=Math.max(1,Number(invitation.invitedSeats||1));
  const attendingSeats=selected==="Yes"?Math.min(maxSeats,Math.max(1,Number(seatSelect.value||1))):0;
  const button=form.querySelector('button[type="submit"]');
  if(button.disabled)return;
  const original=button.textContent;
  const choices=[...form.querySelectorAll('input[name="rsvp"],select')];
  const previousDisabled=choices.map(control=>control.disabled);
  choices.forEach(control=>control.disabled=true);
  button.disabled=true;button.textContent="Saving RSVP…";form.setAttribute("aria-busy","true");
  rsvpStatus.dataset.feedback="pending";rsvpStatus.textContent="Saving attendance…";
  try{
    await callGuestFunction(guestAccessConfig.callableName)({code});
    const response=await callGuestFunction("respondToInvitation")({rsvp:selected,attendingSeats});
    invitation={...invitation,...response.data};
    renderInvitation();
    rsvpStatus.dataset.feedback="saved";
    rsvpStatus.textContent=selected==="Yes"
      ?"Attendance saved: "+Number(response.data?.confirmedSeats||attendingSeats)+" of "+maxSeats+" attending."
      :"Attendance saved: "+selected+".";
  }catch(error){
    console.error(error);
    rsvpStatus.dataset.feedback="error";
    rsvpStatus.textContent=String(error?.code||"").includes("failed-precondition")?"Website confirmation is closed. Contact the couple directly to confirm or change attendance.":"Attendance could not be saved. Reopen your invitation and try again, or contact the couple.";
  }finally{choices.forEach((control,index)=>control.disabled=previousDisabled[index]);button.disabled=false;button.textContent=original;form.removeAttribute("aria-busy")}
});

document.addEventListener("wedding:public-details",event=>{
  published=event.detail||{};
  renderPublic();
});
renderPublic();
startPublicWedding().catch(error=>console.warn("Could not load public wedding details:",error));
loadInvitation().catch(error=>{
  console.error(error);
  invitation=null;
  if(guideNav)guideNav.hidden=true;
  configureConfirmation();
  status.textContent="We couldn't verify this private invitation. Please reopen the original invitation link.";
});
