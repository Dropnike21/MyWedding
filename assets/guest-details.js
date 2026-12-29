import { guestAccessConfig } from "./guest-config.js?v=20261119-guestdetails1";
import { getGuestClient, callGuestFunction } from "./firebase-services.js?v=20261119-guestdetails1";
import { start as startPublicWedding } from "./public-wedding.js?v=20261225-visual1";
import {startMedia} from "./wedding-media.js?v=20261229-storybook1";

const CODE_PATTERN=/^[A-HJ-NP-Z2-9]{8}$/;
const normalize=value=>String(value||"").toUpperCase().replace(/[^A-Z0-9]/g,"").slice(0,8);
const code=normalize(location.hash.slice(1));
if(CODE_PATTERN.test(code))window.WeddingInvitationReturn?.candidate(code);
const codeEntry=document.getElementById("booklet-code-entry");
codeEntry?.addEventListener("submit",event=>{
  event.preventDefault();
  const value=normalize(document.getElementById("booklet-code-input").value);
  if(!CODE_PATTERN.test(value)){document.getElementById("booklet-code-error").textContent="Enter all eight characters from your invitation.";return;}
  history.replaceState(null,"",location.pathname+location.search+"#"+value);
  location.reload();
});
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
// Fixed booklet. Actual HTML pages and the existing RSVP form remain
// accessible; only the visible leaf/spread is interactive.
const pages=[...document.querySelectorAll("[data-book-page]")];
const spread=document.getElementById("booklet-spread");
const stage=document.getElementById("booklet-stage");
const bookNav=document.getElementById("booklet-navigation");
const contents=document.getElementById("booklet-contents");
const wide=matchMedia("(min-width: 900px)");
const reduceMotion=matchMedia("(prefers-reduced-motion: reduce)");
let pageIndex=0,visiblePages=[0],bookReady=false,turningLeaf=null,readingMode=false;
const readingButton=document.getElementById("booklet-reading-mode");
let photoDialog=null;
const prevButtons=[document.getElementById("booklet-prev"),document.getElementById("booklet-side-prev")];
const nextButtons=[document.getElementById("booklet-next"),document.getElementById("booklet-side-next")];
// The fixed viewport never hides longer guest instructions. Indicate
// remaining content only when a visible page actually needs scrolling.
let overflowFrame=0;
function updatePageOverflow(){
  overflowFrame=0;
  for(const page of pages){
    if(page.hidden)continue;
    const content=page.querySelector(".booklet-page-content");
    const hint=page.querySelector(".booklet-scroll-hint");
    if(!content||!hint)continue;
    const overflow=content.scrollHeight-content.clientHeight>3;
    const remaining=content.scrollHeight-content.clientHeight-content.scrollTop>3;
    hint.hidden=!overflow||!remaining;
    const title=page.getAttribute("aria-label")||"Invitation page";
    const label=title+(overflow?". Scroll within this page to read all content.":" content");
    if(content.getAttribute("aria-label")!==label)content.setAttribute("aria-label",label);
  }
}
function scheduleOverflowCheck(){
  if(!overflowFrame)overflowFrame=requestAnimationFrame(updatePageOverflow);
}
for(const page of pages){
  const content=page.querySelector(".booklet-page-content");
  if(!content)continue;
  content.addEventListener("scroll",scheduleOverflowCheck,{passive:true});
  content.addEventListener("load",scheduleOverflowCheck,true);
  if(typeof MutationObserver==="function"){
    const observer=new MutationObserver(scheduleOverflowCheck);
    observer.observe(content,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:["hidden","src","class","style"]});
  }
  if(typeof ResizeObserver==="function"){
    const observer=new ResizeObserver(scheduleOverflowCheck);
    observer.observe(content);
  }
}
window.addEventListener("resize",scheduleOverflowCheck,{passive:true});
document.fonts?.ready.then(scheduleOverflowCheck);
function spreadFor(index){
  if(readingMode)return pages.map((_,i)=>i);
  if(!wide.matches||index===0||index===pages.length-1)return [index];
  const first=index%2===1?index:index-1;
  return [first,first+1];
}
function discardTurn(){
  if(turningLeaf){
    turningLeaf.getAnimations?.().forEach(animation=>animation.cancel());
    turningLeaf.remove();
    turningLeaf=null;
  }
}
function turnLeaf(direction,incoming){
  discardTurn();
  if(reduceMotion.matches||typeof stage.animate!=="function")return;
  // One temporary two-sided paper leaf, never an interactive copy of RSVP.
  const old=pages[direction>0?visiblePages.at(-1):visiblePages[0]];
  if(!old)return;
  const rect=old.getBoundingClientRect(),parent=stage.getBoundingClientRect();
  // Very long content is better changed instantly than rasterized.
  if(!rect.width||!rect.height||rect.height>1600)return;
  const leaf=document.createElement("div");
  leaf.className="booklet-turn-leaf";
  leaf.setAttribute("aria-hidden","true");leaf.inert=true;
  const cleanClone=page=>{
  const front=page.cloneNode(true);front.hidden=false;front.inert=true;
  for(const el of [front,...front.querySelectorAll("*")]){
    for(const attr of ["id","data-book-page","data-media-slot","data-media-caption","data-book-src","data-guide-section","name","href","for","aria-labelledby","aria-describedby"])el.removeAttribute(attr);
    if(el.matches("input,select,textarea,button,a,summary")){el.setAttribute("tabindex","-1");if("disabled" in el)el.disabled=true;}
  }
  return front;
  };
  const front=cleanClone(old);
  front.classList.add("booklet-turn-front");
  const back=cleanClone(pages[incoming]||old);
  back.classList.add("booklet-turn-back","storybook-real-back");
  leaf.append(front,back);
  Object.assign(leaf.style,{left:(rect.left-parent.left)+"px",top:(rect.top-parent.top)+"px",width:rect.width+"px",height:rect.height+"px",transformOrigin:direction>0?"left center":"right center"});
  stage.append(leaf);turningLeaf=leaf;
  const originalContent=old.querySelector(".booklet-page-content");
  const copiedContent=front.querySelector(".booklet-page-content");
  if(originalContent&&copiedContent)copiedContent.scrollTop=originalContent.scrollTop;
  const angle=degrees=>"rotateY("+(-direction*degrees)+"deg)";
  const animation=leaf.animate([
    {transform:angle(0),opacity:1},
    {transform:angle(42),opacity:1,offset:.3},
    {transform:angle(92),opacity:1,offset:.57},
    {transform:angle(160),opacity:.95,offset:.86},
    {transform:angle(178),opacity:0}
  ],{duration:660,easing:"cubic-bezier(.35,.08,.28,1)",fill:"forwards"});
  animation.finished.catch(()=>{}).finally(()=>{leaf.remove();if(turningLeaf===leaf)turningLeaf=null;});
}
function showBookPage(index,{focus=true,animate=true}={}){
  if(!bookReady)return;
  index=Math.max(0,Math.min(pages.length-1,index));
  const shown=spreadFor(index);
  const changed=shown.join(",")!==visiblePages.join(",");
  if(changed&&animate&&!readingMode)turnLeaf(index>pageIndex?1:-1,index>pageIndex?shown[0]:shown.at(-1));
  else if(!animate)discardTurn();
  pageIndex=index;visiblePages=shown;
  pages.forEach((page,i)=>{
    const active=shown.includes(i);page.hidden=!active;page.inert=!active;
    if(active){
      if(changed){const content=page.querySelector(".booklet-page-content");if(content)content.scrollTop=0;}
      const slots=[];
      for(const image of page.querySelectorAll("[data-book-src]")){
        if(!image.getAttribute("src"))image.src=image.dataset.bookSrc;
        image.removeAttribute("data-book-src");
      }
      for(const el of page.querySelectorAll("[data-media-slot]"))slots.push(el.dataset.mediaSlot);
      if(slots.length)startMedia([...new Set(slots)]);
    }
  });
  spread.classList.toggle("is-spread",shown.length===2);
  stage.classList.toggle("is-spread",shown.length===2);
  guideNav.querySelectorAll("[data-guide-section]").forEach(button=>{if(shown.some(i=>pages[i].id===button.dataset.guideSection))button.setAttribute("aria-current","page");else button.removeAttribute("aria-current");});
  prevButtons.forEach(btn=>{btn.disabled=shown[0]===0;});
  nextButtons.forEach(btn=>{btn.disabled=shown.at(-1)===pages.length-1;});
  const label=shown.length===2?(shown[0]+1)+"–"+(shown[1]+1):String(shown[0]+1);
  document.getElementById("booklet-page-number").textContent=label+" / "+pages.length;
  document.getElementById("booklet-page-caption").textContent=shown.map(i=>pages[i].getAttribute("aria-label").split(": ").at(-1)).join(" · ");
  if(focus){pages[index].focus({preventScroll:true});if(readingMode)pages[index].scrollIntoView({block:"start",behavior:"instant"});}
  scheduleOverflowCheck();
}
function stepBook(direction){
  if(readingMode||!bookReady)return;
  showBookPage(direction>0?visiblePages.at(-1)+1:visiblePages[0]-1);
}
prevButtons.forEach(btn=>btn?.addEventListener("click",()=>stepBook(-1)));
nextButtons.forEach(btn=>btn?.addEventListener("click",()=>stepBook(1)));
document.getElementById("booklet-open")?.addEventListener("click",()=>showBookPage(1));
document.addEventListener("click",event=>{
  const button=event.target.closest("[data-guide-section]");
  if(!button||!bookReady)return;
  const index=pages.findIndex(page=>page.id===button.dataset.guideSection);
  if(index<0)return;
  contents.open=false;showBookPage(index);
});
readingButton?.addEventListener("click",()=>{
  if(!bookReady)return;
  readingMode=!readingMode;
  document.body.classList.toggle("storybook-reading",readingMode);
  readingButton.setAttribute("aria-pressed",String(readingMode));
  readingButton.textContent=readingMode?"Return to flipbook":"Switch to reading view";
  contents.open=false;
  bookNav.hidden=readingMode;
  document.getElementById("booklet-side-prev").hidden=readingMode;
  document.getElementById("booklet-side-next").hidden=readingMode;
  showBookPage(pageIndex,{focus:true,animate:false});
  if(!readingMode)window.scrollTo(0,0);
});
wide.addEventListener("change",()=>showBookPage(pageIndex,{focus:false,animate:false}));
reduceMotion.addEventListener("change",()=>{if(reduceMotion.matches)discardTurn();});
window.addEventListener("pagehide",discardTurn);
document.addEventListener("keydown",event=>{
  if(!bookReady||readingMode||photoDialog?.open||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey||event.target.closest("input,select,textarea,button,a,summary,[contenteditable]"))return;
  if(event.key==="ArrowRight"||event.key==="ArrowLeft"){event.preventDefault();stepBook(event.key==="ArrowRight"?1:-1);}
});
let touchStart=null;
stage.addEventListener("touchstart",event=>{
  touchStart=event.touches.length===1&&!event.target.closest("input,select,textarea,button,a")?{x:event.touches[0].clientX,y:event.touches[0].clientY}:null;
},{passive:true});
stage.addEventListener("touchend",event=>{
  if(!touchStart)return;
  const point=event.changedTouches[0],dx=point.clientX-touchStart.x,dy=point.clientY-touchStart.y;
  touchStart=null;
  if(Math.abs(dx)>65&&Math.abs(dx)>Math.abs(dy)*1.7)stepBook(dx<0?1:-1);
},{passive:true});
stage.addEventListener("touchcancel",()=>{touchStart=null;},{passive:true});
// Mouse/pen corner drag complements the existing touch swipe and buttons.
let cornerDrag=null;
stage.addEventListener("pointerdown",event=>{
  if(!bookReady||readingMode||event.pointerType==="touch"||event.button!==0||event.target.closest("button,a,input,select,textarea,summary,img"))return;
  const page=event.target.closest("[data-book-page]");if(!page)return;
  const r=page.getBoundingClientRect(),x=event.clientX-r.left,y=event.clientY-r.top;
  if(y<r.height-64)return;
  const direction=x<48?-1:x>r.width-48?1:0;
  if(!direction||(direction<0?prevButtons[0].disabled:nextButtons[0].disabled))return;
  cornerDrag={id:event.pointerId,x:event.clientX,direction};
  stage.setPointerCapture?.(event.pointerId);event.preventDefault();
});
stage.addEventListener("pointerup",event=>{
  if(!cornerDrag||cornerDrag.id!==event.pointerId)return;
  const drag=cornerDrag;cornerDrag=null;
  if((drag.x-event.clientX)*drag.direction>45)stepBook(drag.direction);
});
stage.addEventListener("pointercancel",()=>{cornerDrag=null;});
// A single native dialog, never an external share URL or a second RSVP form.
function openPhoto(img){
  if(!bookReady||!img.currentSrc||!img.naturalWidth)return;
  const source=img.currentSrc;
  if(!photoDialog){
    photoDialog=document.createElement("dialog");photoDialog.className="storybook-photo-dialog";
    photoDialog.setAttribute("aria-label","Enlarged invitation photograph");
    const bar=document.createElement("div");bar.className="storybook-photo-toolbar";
    const close=document.createElement("button");close.type="button";close.textContent="Close";
    const download=document.createElement("a");download.textContent="Save image";download.download="wedding-photo.jpg";
    const label=document.createElement("label");label.textContent="Zoom ";
    const zoom=document.createElement("input");zoom.type="range";zoom.min="1";zoom.max="3";zoom.step=".25";zoom.value="1";label.append(zoom);
    const viewport=document.createElement("div");viewport.className="storybook-photo-viewport";
    const enlarged=document.createElement("img");viewport.append(enlarged);bar.append(close,label,download);photoDialog.append(bar,viewport);document.body.append(photoDialog);
    close.addEventListener("click",()=>photoDialog.close());
    zoom.addEventListener("input",()=>{enlarged.style.width=Number(zoom.value)*100+"%";});
    photoDialog.addEventListener("close",()=>{enlarged.removeAttribute("src");download.removeAttribute("href");});
  }
  const enlarged=photoDialog.querySelector("img"),download=photoDialog.querySelector("a"),zoom=photoDialog.querySelector("input");
  enlarged.src=source;enlarged.alt=img.alt;enlarged.style.width="100%";zoom.value="1";
  download.href=source;download.download=img.dataset.mediaSlot?.startsWith("attire")?"wedding-attire-"+img.dataset.mediaSlot+".jpg":"wedding-photo."+ (source.includes(".webp")?"webp":"jpg");
  photoDialog.showModal();
}
function enablePhotoButtons(){
  for(const img of document.querySelectorAll(".booklet-page img[data-media-slot]")){
    if(img.dataset.storybookZoom)return;
    img.dataset.storybookZoom="true";img.tabIndex=0;img.setAttribute("role","button");img.setAttribute("aria-label",(img.alt||"Wedding photograph")+". View larger");
    img.addEventListener("click",()=>openPhoto(img));
    img.addEventListener("keydown",event=>{if(event.key==="Enter"||event.key===" "){event.preventDefault();openPhoto(img);}});
  }
}
function enableBooklet(){
  bookReady=true;enablePhotoButtons();guideNav.hidden=false;contents.hidden=false;bookNav.hidden=false;
  document.getElementById("booklet-open").hidden=false;
  document.getElementById("booklet-side-prev").hidden=false;
  document.getElementById("booklet-side-next").hidden=false;
  showBookPage(0,{focus:false,animate:false});
}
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
    ["whatToBring","What to bring"],
    ["preparation","Things to prepare"],["venueInstructions","Venue instructions"],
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
  empty.hidden=Boolean(grid.children.length);
}
function deadlinePassed(deadline, now=Date.now()){
  return /^20\d{2}-\d{2}-\d{2}$/.test(deadline||"")&&new Date(now+8*3600000).toISOString().slice(0,10)>deadline;
}
function configureConfirmation(){
  const mode=String(published.rsvpMode||"Both");
  messenger.hidden=!invitation||mode==="Website only";
  form.hidden=!invitation||mode==="Messenger only"||deadlinePassed(published.rsvpDeadline);
  const replyInstructions=messenger.querySelector("p");
  if(replyInstructions)replyInstructions.textContent=form.hidden?"Reply to your original Messenger invitation with your attendance and seat count.":"Or reply to your original Messenger invitation with your attendance and seat count.";
  scheduleOverflowCheck();
  if(deadlineNotice){deadlineNotice.hidden=!invitation||!published.rsvpDeadline;deadlineNotice.textContent=deadlinePassed(published.rsvpDeadline)?"RSVP deadline has passed. Contact the couple directly if your plans change.":"Please respond by "+formatDate(published.rsvpDeadline)+" (Philippine time).";}
  const current=document.getElementById("guest-current-attendance");if(current)current.hidden=!invitation;
}
function renderPublic(){
  text("details-date",formatDate(published.date)+(published.date&&published.dateTentative?" (tentative)":""));
  text("details-ceremony",String(published.ceremony||"Ceremony to be confirmed"));
  text("details-venue",String(published.venueName||"Venue to be confirmed")+(published.venueName&&published.venueTentative?" (tentative)":""));
  text("details-city",String(published.city||"Location to be confirmed"));
  text("details-rsvp-deadline",published.rsvpDeadline?formatDate(published.rsvpDeadline):"To be confirmed");
  text("booklet-cover-date",formatDate(published.date)+(published.date&&published.dateTentative?" (tentative)":""));
  text("booklet-attire",String(published.guestGuide?.attire||"Dress code to be confirmed."));
  const wear=document.getElementById("booklet-what-to-wear");wear.textContent=String(published.guestGuide?.whatToWear||"");wear.hidden=!wear.textContent.trim();
  text("booklet-arrival",String(published.guestGuide?.arrival||"Arrival details to be confirmed."));
  text("booklet-ceremony",String(published.ceremony||"Ceremony details to be confirmed."));
  const destination=[published.venueName,published.city].filter(Boolean).join(", ");
  for(const id of ["booklet-directions","booklet-closing-directions"]){const link=document.getElementById(id);link.hidden=!destination||!published.venueName||published.venueTentative!==false;if(!link.hidden)link.href="https://www.google.com/maps/search/?api=1&query="+encodeURIComponent(destination);else link.removeAttribute("href");}
  renderGuide();
  configureConfirmation();
}
function renderInvitation(){
  if(!invitation)return;
  party.textContent="For "+(invitation.partyLabel||"our invited guest");
  const seats=Math.max(1,Number(invitation.invitedSeats||1));
  seatsNode.textContent=seats+" seat"+(seats===1?"":"s");
  text("booklet-reserved-seats",seatsNode.textContent);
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
    status.textContent="Enter the private code from your invitation to open your booklet.";
    if(codeEntry)codeEntry.hidden=false;
    form.hidden=true;messenger.hidden=true;
    return;
  }
  cameraLink.href="./index.html?camera=1#camera/"+code;
  await guestUser();
  const response=await callGuestFunction("getInvitationDetails")({code});
  invitation=response.data||{};
  window.WeddingInvitationReturn?.remember(code);
  if(codeEntry)codeEntry.hidden=true;
  cameraLink.hidden=false;
  renderInvitation();
  configureConfirmation();
  enableBooklet();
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
  }finally{button.disabled=false;button.textContent=original;choices.forEach((control,index)=>control.disabled=previousDisabled[index]);form.removeAttribute("aria-busy")}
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
  if(String(error?.code||"").includes("permission-denied"))window.WeddingInvitationReturn?.clearIf(code);
  if(codeEntry)codeEntry.hidden=false;
  if(guideNav)guideNav.hidden=true;
  configureConfirmation();
  status.textContent="We couldn't verify this private invitation. Please reopen the original invitation link.";
});
