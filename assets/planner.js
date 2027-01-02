import { plannerFirestore } from "./planner-firestore.js?v=20261229-venue7";
import {mountMediaEditor,ALL_MEDIA_SLOTS} from "./wedding-media.js?v=20261227-media1";
import { callWeddingFunction } from "./firebase-services.js?v=20261119-guestdetails1";
(() => {
"use strict";

const STORAGE_KEY = "mywedding_planner_demo_v2";
const VERSION = 2;
const root = document.getElementById("planner-workspace");
if (!root) return;

const money = new Intl.NumberFormat("en-PH",{style:"currency",currency:"PHP",minimumFractionDigits:2,maximumFractionDigits:2});
const esc = value => String(value ?? "").replace(/[&<>"']/g, ch => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;"}[ch]));
const uid = prefix => prefix + "-" + (crypto.randomUUID ? crypto.randomUUID() : Date.now()+"-"+Math.random().toString(36).slice(2));
const todayISO = () => new Date(Date.now()+8*3600000).toISOString().slice(0,10);

const categories = [
  "Venue + catering","Photo / video","Attire","Bride attire","Groom attire","Rings",
  "Hair + makeup","Civil ceremony + documents","Flowers + decor","Cake / dessert",
  "Invites + stationery","Souvenirs / favors","Gifts","Transport","Accommodation",
  "Food / drinks","Technology / website","Miscellaneous","Contingency"
];

function seed() {
  return {
    version: VERSION,
    settings: {
      date: "",
      budget: 0,
      venue: "",
      ceremony: "Civil wedding",
      city: "",
      guestTarget: 0,
      rsvpMode: "Both",
      rsvpDeadline: "",
      dateConfirmed: false,
      venueConfirmed: false,
      guestGuide: {
        attire: "",
        whatToWear: "",
        whatToBring: "",
        preparation: "",
        arrival: "",
        venueInstructions: "",
        transportParking: "",
        reminders: "",
        contact: ""
      },
      civilCashAvailable: "",
      civilMonthlyAngela: 0,
      civilMonthlyJoseph: 0,
      gardenSavingsTarget: 0,
      gardenSavingsSaved: 0,
      gardenSavingsNotes: "",
      notes: ""
    },
    budgetCategories: [
      {id:"b1",name:"Venue + catering",allocated:0},
      {id:"b2",name:"Photo / video",allocated:0},
      {id:"b3",name:"Attire",allocated:0},
      {id:"b4",name:"Hair + makeup",allocated:0},
      {id:"b5",name:"Civil ceremony + documents",allocated:0},
      {id:"b6",name:"Flowers + decor",allocated:0},
      {id:"b7",name:"Cake",allocated:0},
      {id:"b8",name:"Invites + stationery",allocated:0},
      {id:"b9",name:"Transport",allocated:0},
      {id:"b10",name:"Contingency",allocated:0},
      {id:"b11",name:"Bride attire",allocated:0},
      {id:"b12",name:"Groom attire",allocated:0},
      {id:"b13",name:"Rings",allocated:0},
      {id:"b14",name:"Souvenirs / favors",allocated:0},
      {id:"b15",name:"Gifts",allocated:0},
      {id:"b16",name:"Accommodation",allocated:0},
      {id:"b17",name:"Food / drinks",allocated:0},
      {id:"b18",name:"Technology / website",allocated:0},
      {id:"b19",name:"Miscellaneous",allocated:0}
    ],
    guests: [],
    vendors: [],
    payments: [],
    contributions: [],
    tables: [],
    expenses: [],
    tasks: [],
    timeline: [],
    decisions: [],
    team: []
  };
}

function load() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return seed();
    const data = JSON.parse(raw);
    if (!data || data.version !== VERSION) return seed();
    if (!Array.isArray(data.expenses)) data.expenses = [];
    if (!Array.isArray(data.contributions)) data.contributions = [];
    if (!Array.isArray(data.tables)) data.tables = [];
    if (!Array.isArray(data.budgetCategories)) data.budgetCategories = structuredClone(seed().budgetCategories);
    for (const category of seed().budgetCategories) {
      if (!data.budgetCategories.some(item => item.name === category.name)) {
        data.budgetCategories.push(structuredClone(category));
      }
    }
    return data;
  } catch {
    return seed();
  }
}
let db = plannerFirestore.enabled ? seed() : load();
if (plannerFirestore.enabled) localStorage.removeItem(STORAGE_KEY);
let currentView = "overview";
let archiveLoadSequence=0;
let selectedId = null;
let search = "";
let showArchived = false;
let recordModalOpen = false;
let savingsModalOpen = false;
let paymentVendorPrefill = "";
let guestFilter = "All";
let remoteActive = false;
let organizerRole = "local";
let organizerProfile = null;
let saveRevision=0;
let unsavedChanges=false;
let venueDraftSession=null;
// Read-only approved seating projection. Never add it to db or the write queue.
let approvedVenueState={status:"legacy",snapshot:null},approvedReadSequence=0,approvedModule=null;
async function refreshApprovedSeating(){
  const request=++approvedReadSequence,actor=plannerFirestore.user?.uid;
  approvedVenueState={status:"loading",snapshot:null};
  try{
    const module=await import("./venue-approved-summary.js?v=1");
    const snapshot=await plannerFirestore.loadApprovedVenue(actor);
    if(request!==approvedReadSequence||plannerFirestore.user?.uid!==actor||!remoteActive)return false;
    if(snapshot)module.approvedSeating(snapshot,db.guests);
    approvedModule=module;approvedVenueState={status:snapshot?"approved":"legacy",snapshot};
  }catch(error){
    if(request!==approvedReadSequence||plannerFirestore.user?.uid!==actor||!remoteActive)return false;
    approvedVenueState={status:"unavailable",snapshot:null};
  }
  return true;
}
function approvedProjection(){
  return approvedVenueState.status==="approved"?approvedModule.approvedSeating(approvedVenueState.snapshot,db.guests):null;
}
function approvedLocation(guest,projection=approvedProjection()){
  if(projection)return approvedModule.seatLocationLabel(projection,guest.id);
  return approvedVenueState.status==="legacy"?String(guest.table||""):"Approved seating unavailable";
}
function seatingNotice(){
  return approvedVenueState.status==="unavailable"?"<section class='planner-card'><h3>Approved seating unavailable</h3><p>We could not verify whether a layout is approved. Legacy table editing and seating reports are disabled until the seating source can be verified.</p><button data-jump='"+esc(currentView)+"'>Retry seating connection</button></section>":"";
}
function approvedSeatingCard(projection){
  if(!projection)return "";
  const p=projection;
  return '<section class="planner-card"><div class="planner-card-head"><h3>Approved seating · revision '+p.revision+'</h3><button data-jump="venue">Open Venue &amp; seating</button></div><div class="planner-metrics compact">'+metric("Assigned / capacity",p.assigned+" / "+p.capacity,(p.capacity-p.assigned)+" available seats")+metric("Unassigned confirmed",p.unassigned,"Review changes since approval")+metric("Checked in",p.checkedIn+" / "+p.confirmed,p.checkInMismatch+" parties with attendance mismatch")+metric("Seats to review",p.unavailable+p.declined+p.excess,"Unavailable, declined or excess reservations")+'</div><p class="planner-muted">Assignments are taken from the approved layout, not the editable draft. Attendance for split or partially seated parties is counted only in party totals; exact individual arrival seats are not known.</p><div class="planner-table-wrap"><table class="planner-table"><thead><tr><th>Floor / seating object</th><th>Capacity</th><th>Assigned</th><th>Free</th><th>Confirmed</th><th>Checked in</th><th>Review</th></tr></thead><tbody>'+p.groups.map(g=>'<tr><td>'+esc(g.floorName+" / "+g.name)+'</td><td>'+g.capacity+'</td><td>'+g.assigned+'</td><td>'+g.free+'</td><td>'+esc(g.confirmed===null?"Party-level":g.confirmed)+'</td><td>'+esc(g.checkedIn===null?"Party-level":g.checkedIn)+'</td><td>'+esc(g.unavailable||g.declined?(g.unavailable+g.declined)+" seats to review":"—")+'</td></tr>').join("")+'</tbody></table></div></section>';
}
window.addEventListener("beforeunload",event=>{if(remoteActive&&(unsavedChanges||venueDraftSession?.dirty||venueDraftSession?.pending)){event.preventDefault();event.returnValue="";}});

function setSyncState(label,bad=false) {
  const mode=document.querySelector(".planner-mode");
  const note=document.querySelector(".planner-toolbar small");
  const retry=document.getElementById("planner-retry-save");
  if(retry)retry.hidden=!(bad||label==="PLANNER SYNCED");
  const friendly={"SYNCING":"Saving changes…","FIREBASE SYNCED":"All changes saved","PLANNER SYNCED":"Plan saved · website update pending","SYNC ERROR":"Changes not saved","RESETTING":"Clearing planning data…","FIREBASE CONNECTING":"Connecting…","SIGN-IN REQUIRED":"Sign-in required"};
  const state=bad?"error":label==="FIREBASE SYNCED"?"saved":label==="PLANNER SYNCED"?"warning":label==="SYNCING"||label==="RESETTING"||label==="FIREBASE CONNECTING"?"pending":"neutral";
  if(mode){
    mode.innerHTML='<span class="live-dot" aria-hidden="true"></span>'+esc(friendly[label]||label);
    mode.dataset.syncState=state;
    mode.classList.toggle("error",bad);
  }
  if(note && remoteActive){
    note.textContent=bad ? "Sync problem — unsaved changes remain in this tab. Retry before closing." :
      label==="SYNCING"?"Keep this tab open until your changes are saved.":"Your planning records are stored securely.";
  }
}

function save() {
  if(!plannerFirestore.enabled) localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  if(remoteActive){
    const revision=++saveRevision;
    unsavedChanges=true;
    setSyncState("SYNCING");
    return plannerFirestore.queue(db)
      .then(()=>{
        if(revision!==saveRevision)return true;
        unsavedChanges=false;
        // Private records may save before the public-safe website projection
        // is publishable. Do not mislabel that as a failed planning write.
        if (plannerFirestore.publicDetailsError) {
          setSyncState("PLANNER SYNCED");
          const note=document.querySelector(".planner-toolbar small");
          if(note) note.textContent="Plan saved. Public wedding details update is pending Firebase rules publication.";
        } else {
          setSyncState("FIREBASE SYNCED");
        }
        return true;
      })
      .catch(error=>{
        console.error("Planner sync failed",error);
        if(revision!==saveRevision)return false;
        unsavedChanges=true;
        setSyncState("SYNC ERROR",true);
        // Keep a persistent, actionable warning rather than interrupting
        // another task with a browser alert. Retry save remains available.
        const note=document.querySelector(".planner-toolbar small");
        if(note)note.textContent=error?.code==="attendance-conflict"?"Attendance changed on another device. This save was rejected. Export your planning backup before reloading, then review the current guest count. Retrying unchanged edits will not resolve the conflict.":"Changes could not be saved. Keep this tab open and use Retry save.";
        return false;
      });
  }
  return Promise.resolve(true);
}
function budgetIntelligence(data,forecast,paid,vendorCost,expenseCost,confirmed){
  const budget=Math.max(0,num(data.settings.budget));
  const allocated=(data.budgetCategories||[]).reduce((n,c)=>n+num(c.allocated),0);
  const reserve=(data.budgetCategories||[]).filter(c=>c.name==="Contingency").reduce((n,c)=>n+Math.max(0,num(c.allocated)),0);
  const reserveUsed=(data.vendors||[]).filter(v=>v.category==="Contingency").reduce((n,v)=>n+vendorCost(v),0)+(data.expenses||[]).filter(x=>x.category==="Contingency").reduce((n,x)=>n+expenseCost(x),0);
  const reserveRemaining=Math.max(0,reserve-reserveUsed);
  const firm=(data.vendors||[]).filter(v=>!v.archived&&v.status==="Booked"&&v.forecastTreatment!=="Comparison only").reduce((n,v)=>n+Math.max(0,vendorCost(v)-vendorPaid(v)),0)
    +(data.expenses||[]).filter(x=>!x.archived&&["Ordered","Partially paid","Paid","Received"].includes(x.status)).reduce((n,x)=>n+Math.max(0,expenseCost(x)-num(x.paid)),0);
  const outstanding=Math.max(0,forecast-paid);
  const allocatedNames=new Set((data.budgetCategories||[]).map(c=>c.name));
  const unallocated=(data.vendors||[]).filter(v=>!allocatedNames.has(v.category)).reduce((n,v)=>n+vendorCost(v),0)+(data.expenses||[]).filter(x=>!allocatedNames.has(x.category)).reduce((n,x)=>n+expenseCost(x),0)+orphanPaymentTotal("Paid");
  const target=Math.max(0,num(data.settings.guestTarget));
  return {budget,allocated,reserve,reserveUsed,reserveRemaining,headroom:budget-forecast-reserveRemaining,firm,estimated:Math.max(0,outstanding-firm),unallocated,targetCost:target?forecast/target:null,confirmedCost:confirmed>0?forecast/confirmed:null};
}
function active(records) { return (records || []).filter(x => !x.archived); }
function num(v) { const n = Number(v); return Number.isFinite(n) ? n : 0; }
function dateLabel(v) {
  if (!v) return "—";
  const d = new Date(v+"T00:00:00");
  return Number.isNaN(d.getTime()) ? esc(v) : d.toLocaleDateString("en-PH",{month:"short",day:"numeric",year:"numeric"});
}
function daysToWedding() {
  if (!db.settings.date) return "—";
  const d = new Date(db.settings.date+"T00:00:00+08:00").getTime();
  if (!Number.isFinite(d)) return "—";
  return Math.max(0,Math.ceil((d-Date.now())/86400000));
}
// Preserve paid amounts even when a booking is cancelled; never double-count
// a supplier's payment schedule as a separate expense.
function paymentTotal(status) {
  return active(db.payments).filter(p => !status || p.status===status).reduce((s,p)=>s+num(p.amount),0);
}
function vendorPaid(v) {
  return active(db.payments).filter(p=>p.vendorId===v.id && p.status==="Paid").reduce((s,p)=>s+num(p.amount),0);
}
function vendorScheduled(v) {
  return active(db.payments).filter(p=>p.vendorId===v.id && ["Planned","Due"].includes(p.status)).reduce((s,p)=>s+num(p.amount),0);
}
function vendorForecast(v) {
  const paid=vendorPaid(v);
  if(v.archived || v.status==="Cancelled" || v.forecastTreatment==="Comparison only")return paid;
  return Math.max(paid+vendorScheduled(v),num(v.agreed)||num(v.quote),paid);
}
function orphanPaymentTotal(status) {
  const ids=new Set((db.vendors||[]).map(v=>v.id));
  return active(db.payments).filter(p=>!ids.has(p.vendorId)&&p.status===status).reduce((s,p)=>s+num(p.amount),0);
}
function vendorCommitted() {
  return (db.vendors||[]).reduce((s,v)=>s+vendorForecast(v),0)+orphanPaymentTotal("Paid");
}
function expenseForecast(item) {
  const paid=num(item.paid);
  if(item.archived||item.status==="Cancelled")return paid;
  return Math.max(paid,num(item.actualCost)||num(item.expectedCost));
}
function expenseCommitted() {
  return (db.expenses||[]).reduce((sum,item)=>sum+expenseForecast(item),0);
}
function expensePaidTotal() {
  return (db.expenses||[]).reduce((sum,item)=>sum+num(item.paid),0);
}
function totalCommitted() {
  return vendorCommitted()+expenseCommitted();
}
function totalPaid() {
  return paymentTotal("Paid")+expensePaidTotal();
}
function expenseBalance(item) {
  return Math.max(0,expenseForecast(item)-num(item.paid));
}
function categoryForecast(name) {
  return (db.vendors||[]).filter(v=>v.category===name).reduce((sum,v)=>sum+vendorForecast(v),0)
    +(db.expenses||[]).filter(x=>x.category===name).reduce((sum,x)=>sum+expenseForecast(x),0);
}
function categoryPaid(name) {
  return (db.vendors||[]).filter(v=>v.category===name).reduce((sum,v)=>sum+vendorPaid(v),0)
    +(db.expenses||[]).filter(x=>x.category===name).reduce((sum,x)=>sum+num(x.paid),0);
}
function upcomingFinance() {
  const vendors=active(db.vendors).filter(v=>v.status!=="Cancelled"&&v.forecastTreatment!=="Comparison only");
  const ids=new Set(vendors.map(v=>v.id));
  return [
    ...active(db.payments).filter(p=>["Planned","Due"].includes(p.status)&&ids.has(p.vendorId)&&p.dueDate&&num(p.amount)>0)
      .map(p=>({name:p.description,amount:num(p.amount),dueDate:p.dueDate,source:"Supplier payment"})),
    ...active(db.expenses).filter(x=>x.status!=="Cancelled"&&x.dueDate&&expenseBalance(x)>0)
      .map(x=>({name:x.name,amount:expenseBalance(x),dueDate:x.dueDate,source:"Direct expense"}))
  ].sort((a,b)=>a.dueDate.localeCompare(b.dueDate));
}
// Cash-on-hand is entered as of today; monthly contributions are forecasts,
// not transactions. The current month's contribution is already reflected in cash.
function fundingPlan(settings, forecast, paid, dueItems, today) {
  const known=settings.civilCashAvailable!==""&&settings.civilCashAvailable!=null;
  const cash=known?Math.max(0,num(settings.civilCashAvailable)):0;
  const monthly=Math.max(0,num(settings.civilMonthlyAngela))+Math.max(0,num(settings.civilMonthlyJoseph));
  const remaining=Math.max(0,forecast-paid);
  const dated=dueItems.filter(x=>/^\d{4}-\d{2}-\d{2}$/.test(x.dueDate));
  const scheduled=dated.reduce((sum,x)=>sum+Math.max(0,num(x.amount)),0);
  const undated=Math.max(0,remaining-scheduled);
  const monthIndex=d=>Number(d.slice(0,4))*12+Number(d.slice(5,7))-1;
  const current=monthIndex(today);
  const wedding=/^\d{4}-\d{2}-\d{2}$/.test(settings.date||"")?settings.date:"";
  const weddingMonth=wedding?Math.max(current,monthIndex(wedding)):current;
  const months=Math.max(0,weddingMonth-current);
  const buckets=new Map();
  for(const item of dated){
    const key=Math.max(current,monthIndex(item.dueDate));
    buckets.set(key,(buckets.get(key)||0)+Math.max(0,num(item.amount)));
  }
  const last=Math.min(current+120,Math.max(current+5,weddingMonth,...buckets.keys()));
  let running=cash;
  const rows=[];
  for(let key=current;key<=last;key++){
    const incoming=key===current?0:monthly;
    const outgoing=buckets.get(key)||0;
    running+=incoming-outgoing;
    rows.push({month:Math.floor(key/12)+"-"+String(key%12+1).padStart(2,"0"),incoming,outgoing,balance:running});
  }
  return {known,cash,monthly,remaining,scheduled,undated,months,wedding,rows,
    gap:Math.max(0,remaining-cash-monthly*months),
    monthlyNeeded:months?Math.ceil(Math.max(0,remaining-cash)/months*100)/100:null};
}
function supplierComparison(vendors) {
  const grouped=new Map();
  for(const v of active(vendors)){
    if(v.status==="Cancelled")continue;
    const key=v.category||"Uncategorized";
    if(!grouped.has(key))grouped.set(key,[]);
    grouped.get(key).push(v);
  }
  return [...grouped].map(([category,options])=>({category,options:options.sort((a,b)=>(num(a.quote)>0?num(a.quote):Infinity)-(num(b.quote)>0?num(b.quote):Infinity)||String(a.name).localeCompare(String(b.name)))})).sort((a,b)=>a.category.localeCompare(b.category));
}
function contributionTotals(records) {
  const totals={Civil:{Angela:0,Joseph:0,Other:0,net:0},Garden:{Angela:0,Joseph:0,Other:0,net:0}};
  for(const r of active(records)){
    const fund=totals[r.fund];
    if(!fund||!["Deposit","Withdrawal"].includes(r.direction))continue;
    const amount=Math.max(0,num(r.amount))*(r.direction==="Withdrawal"?-1:1);
    const who=["Angela","Joseph"].includes(r.contributor)?r.contributor:"Other";
    fund[who]+=amount;fund.net+=amount;
  }
  return totals;
}
function seatingSummary(guests,tables){
  const normalize=value=>String(value||"").trim().toLowerCase();
  const groups=new Map(active(tables).map(t=>[normalize(t.name),{id:t.id,name:t.name,capacity:Math.max(0,num(t.capacity)),confirmed:0,reserved:0,checkedIn:0}]));
  let unassigned=0,confirmed=0,checkedIn=0,dietary=0,unknownTable=0,checkInMismatch=0;
  for(const g of active(guests)){
    const yes=g.rsvp==="Yes"?Math.min(Math.max(0,num(g.seats)),Math.max(0,num(g.confirmed))):0;
    const present=Math.max(0,num(g.checkedIn));
    confirmed+=yes;checkedIn+=present;
    if(present>yes)checkInMismatch++;
    if(yes&&String(g.dietary||"").trim())dietary++;
    const key=normalize(g.table),group=groups.get(key);
    if(group){group.confirmed+=yes;group.reserved+=g.rsvp==="No"?0:Math.max(0,num(g.seats));group.checkedIn+=present;}
    else {unassigned+=yes;if(key)unknownTable+=yes;}
  }
  return {groups:[...groups.values()],confirmed,unassigned,unknownTable,checkedIn,dietary,checkInMismatch,capacity:[...groups.values()].reduce((n,t)=>n+t.capacity,0)};
}
function ensureBudgetCategory(name) {
  if (!name || db.budgetCategories.some(item=>item.name===name)) return;
  if (remoteActive && organizerRole === "coordinator") return;
  db.budgetCategories.push({id:uid("b"),name,allocated:0});
}
function guestSeats() { return active(db.guests).reduce((s,g)=>s+num(g.seats),0); }
function confirmedSeats() { return active(db.guests).filter(g=>g.rsvp==="Yes").reduce((s,g)=>s+Math.min(num(g.seats),Math.max(0,num(g.confirmed))),0); }
function guestAttendanceSummary(guests) {
  const result={parties:0,seats:0,confirmed:0,pending:0,maybe:0,declined:0,sent:0,followups:0};
  for(const g of active(guests)){
    result.parties++;
    const seats=Math.max(0,num(g.seats));result.seats+=seats;
    if(g.rsvp==="Yes")result.confirmed+=Math.min(seats,Math.max(0,num(g.confirmed)));
    else if(g.rsvp==="No")result.declined+=seats;
    else if(g.rsvp==="Maybe")result.maybe+=seats;
    else result.pending+=seats;
    if(g.invitationSentDate)result.sent++;
    if(g.invitationSentDate&&["Pending","Maybe",""].includes(g.rsvp||"Pending"))result.followups++;
  }
  return result;
}
function guestMatchesFilter(g,filter) {
  if(filter==="Unsent")return !g.invitationSentDate;
  if(filter==="Sent")return Boolean(g.invitationSentDate);
  if(filter==="Follow up")return Boolean(g.invitationSentDate)&&!["Yes","No"].includes(g.rsvp);
  if(filter==="Dietary notes")return Boolean(String(g.dietary||"").trim());
  if(filter==="Not checked in")return g.rsvp==="Yes"&&num(g.checkedIn)<num(g.confirmed);
  return filter==="All"||(g.rsvp||"Pending")===filter;
}
function planningDeadlines(data) {
  const rows=[];
  const add=(view,record,label,date,kind)=>{if(/^\d{4}-\d{2}-\d{2}$/.test(date||""))rows.push({view,id:record.id,label,date,kind})};
  for(const t of active(data.tasks))if(t.status!=="Done")add("tasks",t,t.title,t.dueDate,"Task");
  for(const v of active(data.vendors))if(!["Booked","Cancelled"].includes(v.status)){add("vendors",v,v.name,v.reserveBy,"Booking decision");add("vendors",v,v.name,v.quoteValidUntil,"Quotation expiry");}
  for(const d of active(data.decisions))if(!["Decided","Deferred"].includes(d.status))add("decisions",d,d.title,d.dueDate,"Decision");
  for(const x of active(data.expenses))if(x.status!=="Cancelled"){
    if(Math.max(num(x.actualCost)||num(x.expectedCost),num(x.paid))>num(x.paid))add("expenses",x,x.name,x.dueDate,"Expense payment");
    if(x.status!=="Received")add("expenses",x,x.name,x.pickupDate,"Pickup / delivery");
  }
  for(const g of active(data.guests))if(g.invitationSentDate&&!["Yes","No"].includes(g.rsvp))add("guests",g,g.name,g.followUpDate,"RSVP follow-up");
  const vendorIds=new Set(active(data.vendors).filter(v=>v.status!=="Cancelled"&&v.forecastTreatment!=="Comparison only").map(v=>v.id));
  for(const p of active(data.payments))if(["Planned","Due"].includes(p.status)&&vendorIds.has(p.vendorId))add("budget",p,p.description,p.dueDate,"Supplier payment");
  return rows.sort((a,b)=>a.date.localeCompare(b.date)||a.label.localeCompare(b.label));
}
function openTasks() { return active(db.tasks).filter(t=>t.status!=="Done").length; }
function overdueTasks() {
  return active(db.tasks).filter(t=>t.status!=="Done" && t.dueDate && t.dueDate<todayISO()).length;
}
function statusBadge(value) {
  const key=String(value||"").toLowerCase().replace(/\s+/g,"-");
  return '<span class="planner-status planner-status-'+esc(key)+'">'+esc(value||"—")+'</span>';
}
function metric(label,value,note="") {
  return '<article class="planner-metric"><span>'+esc(label)+'</span><strong>'+esc(value)+'</strong><small>'+esc(note)+'</small></article>';
}
function header(title,sub,actions="") {
  return '<div class="planner-page-head"><div><span class="eyebrow">WEDDING STUDIO</span><h2>'+esc(title)+'</h2><p>'+esc(sub)+'</p></div><div class="planner-page-actions">'+actions+'</div></div>';
}
function empty(message){return '<div class="planner-empty"><strong>Nothing here yet.</strong><p>'+esc(message)+'</p></div>';}

function financeTabs(view){
  const current=["vendors","expenses","contributions"].includes(view)?view:"budget";
  const items=organizerRole==="coordinator"
    ? [["vendors","Suppliers"],["expenses","Direct expenses"]]
    : [["budget","Summary & payments"],["vendors","Suppliers"],["expenses","Direct expenses"],["contributions","Contributions"]];
  return '<nav class="planner-finance-tabs" aria-label="Budget and spending sections">'+
    items.map(([key,label])=>'<button type="button" data-finance-view="'+key+'" class="'+(current===key?"active":"")+'"'+(current===key?' aria-current="page"':'')+'>'+label+'</button>').join("")+
    '</nav>';
}
function bindFinanceTabs(){
  root.querySelectorAll("[data-finance-view]").forEach(button=>button.addEventListener("click",()=>switchPlanner(button.dataset.financeView)));
}

const schemas = {
  guests:{
    title:"Guests & RSVPs",singular:"guest",collection:"guests",
    subtitle:"Track invitation distribution, online and Messenger responses, and follow-up dates.",
    fields:[
      ["name","Guest / family name","text",true],
      ["side","Invited by","select",true,["Angela","Joseph","Shared"]],
      ["seats","Estimated seats","number",true],
      ["rsvp","Attendance","select",true,["Pending","Yes","No","Maybe"]],
      ["confirmed","Confirmed attending","number",false],
      ["invitationSentDate","Invitation sent date (manual)","date",false],
      ["invitationChannel","Sent via","select",false,["","Messenger","Email","Printed","In person","Other"]],
      ["followUpDate","Follow-up date","date",false],
      ["relationship","Relationship","select",false,["","Immediate family","Relative","Friend","Coworker","Sponsor","Family group","Other"]],
      ["priority","Priority","select",false,["","Must invite","Preferred","Optional"]],
      ["table","Reception table (use registered table name)","text",false],
      ["dietary","Dietary requirements / allergies (private)","textarea",false],
      ["checkedIn","Guests checked in (manual count)","number",false],
      ["contact","Contact / Messenger","text",false],
      ["notes","Notes","textarea",false]
    ],
    columns:[["name","Guest"],["side","Side"],["seats","Seats"],["rsvp","Attendance"],["confirmed","Confirmed"],["invitationSentDate","Sent"],["followUpDate","Follow-up"],["table","Table"],["checkedIn","Checked in"],["dietary","Dietary notes"]]
  },
  vendors:{
    title:"Suppliers & Bookings",singular:"supplier",collection:"vendors",
    subtitle:"Compare quotations, record commitments, and keep booking details together.",
    fields:[
      ["name","Supplier / business","text",true],
      ["category","Budget category","select",true,categories],
      ["contact","Contact","text",false],
      ["package","Package / inclusions","textarea",false],
      ["forecastTreatment","Budget treatment","select",false,["","Include","Comparison only"]],
      ["contractStatus","Contract status","select",false,["","Not requested","Requested","Under review","Signed","Not required"]],
      ["contractLink","Contract / quotation reference URL","url",false],
      ["arrivalTime","Wedding-day arrival time","time",false],
      ["arrivalStatus","Arrival status","select",false,["","Expected","On site","Delayed","Completed"]],
      ["dayContact","Wedding-day point of contact","text",false],
      ["quoteValidUntil","Quotation valid until","date",false],
      ["quote","Quotation (PHP)","number",false],
      ["agreed","Agreed cost (PHP)","number",false],
      ["status","Booking status","select",true,["To inquire","Quoted","Considering","Booked","Cancelled"]],
      ["reserveBy","Reserve / decide by","date",false],
      ["notes","Notes","textarea",false]
    ],
    columns:[["name","Supplier"],["category","Category"],["quote","Quote"],["agreed","Agreed"],["forecastTreatment","Budget treatment"],["contractStatus","Contract"],["status","Status"]]
  },
  expenses:{
    title:"Direct Expenses",singular:"expense",collection:"expenses",
    subtitle:"Track one-off purchases and services that are not managed as supplier bookings, such as attire, rings, favors and legal fees.",
    fields:[
      ["name","Item / expense","text",true],
      ["category","Budget category","select",true,categories],
      ["forWho","For","select",false,["","Angela","Joseph","Both","Guests","Wedding day","Other"]],
      ["purchaseType","Purchase type","select",false,["","Buy","Rent","Borrow","DIY","Service","Other"]],
      ["quantity","Quantity","number",false],
      ["unitCost","Unit cost (PHP)","number",false],
      ["expectedCost","Expected total (PHP)","number",false],
      ["actualCost","Actual total (PHP)","number",false],
      ["paid","Paid so far (PHP)","number",false],
      ["status","Status","select",true,["Researching","Chosen","Ordered","Partially paid","Paid","Received","Cancelled"]],
      ["dueDate","Payment / order due","date",false],
      ["pickupDate","Pickup / delivery","date",false],
      ["supplier","Store / seller","text",false],
      ["link","Product / reference link","url",false],
      ["receiptLink","Receipt reference URL","url",false],
      ["notes","Notes","textarea",false]
    ],
    columns:[["name","Item"],["category","Category"],["forWho","For"],["expectedCost","Expected"],["actualCost","Actual"],["paid","Paid"],["balance","Balance"],["status","Status"]]
  },
  contributions:{
    title:"Contribution ledger",singular:"contribution",collection:"contributions",
    subtitle:"Record actual deposits and withdrawals separately from planned savings and wedding payments.",
    fields:[
      ["name","Description","text",true],["fund","Wedding fund","select",true,["Civil","Garden"]],
      ["contributor","Contributor","select",true,["Angela","Joseph","Other"]],
      ["direction","Transaction type","select",true,["Deposit","Withdrawal"]],
      ["amount","Amount (PHP)","number",true],["transactionDate","Transaction date","date",true],
      ["receiptLink","Receipt / transfer reference URL","url",false],["notes","Notes","textarea",false]
    ],
    columns:[["transactionDate","Date"],["name","Description"],["fund","Fund"],["contributor","Contributor"],["direction","Type"],["amount","Amount"]]
  },
  tables:{
    title:"Reception tables",singular:"table",collection:"tables",
    subtitle:"Register table names and capacities, then assign those names in guest records. Capacity alerts are advisory.",
    fields:[["name","Table name / number","text",true],["capacity","Seat capacity","number",true],["notes","Notes","textarea",false]],
    columns:[["name","Table"],["capacity","Capacity"],["notes","Notes"]]
  },
  tasks:{
    title:"Wedding Checklist",singular:"task",collection:"tasks",
    subtitle:"Assign actions, priorities and deadlines so nothing important gets lost.",
    fields:[
      ["title","Task","textarea",true],
      ["workstream","Workstream","text",false],
      ["owner","Owner","select",false,["","Angela","Joseph","Both","Other"]],
      ["dueDate","Target date","date",false],
      ["priority","Priority","select",true,["Critical","High","Medium","Low"]],
      ["status","Status","select",true,["Not started","In progress","Waiting","Done"]],
      ["notes","Notes","textarea",false]
    ],
    columns:[["title","Task"],["owner","Owner"],["dueDate","Due"],["priority","Priority"],["status","Status"]]
  },
  timeline:{
    title:"Wedding-day Timeline",singular:"timeline item",collection:"timeline",
    subtitle:"Build the run of show for preparations, ceremony, photos, reception and supplier movements.",
    fields:[
      ["time","Time","time",true],
      ["title","Activity","text",true],
      ["location","Location","text",false],
      ["owner","Lead / owner","text",false],
      ["status","Status","select",true,["Draft","Confirmed","In progress","Done","Delayed"]],
      ["notes","Notes","textarea",false]
    ],
    columns:[["time","Time"],["title","Activity"],["location","Location"],["owner","Lead"],["status","Status"]]
  },
  decisions:{
    title:"Decision Log",singular:"decision",collection:"decisions",
    subtitle:"Track unresolved choices, who owns them, and the final decision once made.",
    fields:[
      ["title","Decision needed","textarea",true],
      ["owner","Owner","select",false,["","Angela","Joseph","Both"]],
      ["dueDate","Decide by","date",false],
      ["status","Status","select",true,["Open","Researching","Decided","Deferred"]],
      ["decision","Final decision","textarea",false],
      ["notes","Notes / rationale","textarea",false]
    ],
    columns:[["title","Decision"],["owner","Owner"],["dueDate","Due"],["status","Status"]]
  },
};

function canOpenPlannerView(view,role=organizerRole){
  if(role==="finance")return !["settings","guestguide","visuals","guests","tables","venue","tasks","timeline","decisions","photos","operations"].includes(view);
  if(role==="coordinator")return !["settings","guestguide","visuals","photos"].includes(view);
  return true;
}
function studioShortcuts(role){
  return [
    ["guests","Guests & RSVPs","Manage seats and attendance"],
    ["venue","Venue & seating","Design a measured floor plan"],
    ["photos","Invitation links & photos","Send invitations and check camera uploads"],
    ["visuals","Website images","Change covers, photos and attire colors"],
    ["budget","Budget & spending","Review suppliers, expenses and payments"],
    ["tasks","Checklist","See what needs to be done"],
    ["operations","Wedding-day operations","Manage arrivals and check-in"]
  ].filter(([view])=>canOpenPlannerView(view,role));
}
function renderOverview() {
  const supplierCommitted=vendorCommitted(), personalCommitted=expenseCommitted();
  const committed=totalCommitted(), paid=totalPaid(), remaining=num(db.settings.budget)-committed;
  const deadlines=planningDeadlines(db).filter(x=>organizerRole==="finance"?["budget","expenses","vendors"].includes(x.view):organizerRole==="coordinator"?x.view!=="budget":true);
  const recentTasks=active(db.tasks).filter(t=>t.status!=="Done").sort((a,b)=>(a.dueDate||"9999").localeCompare(b.dueDate||"9999")).slice(0,5);
  const decisions=active(db.decisions).filter(d=>d.status!=="Decided").slice(0,4);
  const essentials=active(db.expenses)
    .filter(item=>!["Received","Cancelled"].includes(item.status))
    .sort((a,b)=>(a.pickupDate||a.dueDate||"9999").localeCompare(b.pickupDate||b.dueDate||"9999"))
    .slice(0,5);
  root.innerHTML =
    header("Wedding Overview",remoteActive?"A consolidated view of your live Firebase wedding plan.":"A consolidated view of the plans stored in this browser.",(organizerRole==="finance"?"<button class='button primary planner-compact' data-jump='budget'>Open budget</button>":"<button class='button primary planner-compact' data-new-view='guests'>+ Add guest</button>"))+
    '<div class="planner-metrics">'+
      metric("Days to wedding",daysToWedding(),dateLabel(db.settings.date))+
      metric("Estimated seats",guestSeats(),active(db.guests).length+" guest entries")+
      metric("Confirmed seats",confirmedSeats(),active(db.guests).filter(g=>g.rsvp==="Yes").length+" accepted invites")+
      metric("Forecast headroom",money.format(remaining),"Budget less projected cost")+
      metric("Amount paid",money.format(paid),"supplier payments + direct expenses")+
      metric("Open tasks",openTasks(),overdueTasks()+" overdue")+
    '</div>'+
    '<section class="planner-card studio-shortcuts"><div class="planner-card-head"><h3>Quick actions</h3></div><div class="studio-shortcut-grid">'+
      studioShortcuts(organizerRole).map(([view,title,description])=>'<button type="button" data-jump="'+esc(view)+'"><strong>'+esc(title)+'</strong><small>'+esc(description)+'</small><span aria-hidden="true">→</span></button>').join("")+
    '</div></section>'+
    '<section class="planner-card"><div class="planner-card-head"><h3>Action center · deadlines</h3><span>'+deadlines.filter(x=>x.date<todayISO()).length+' overdue</span></div><p class="planner-muted">Automatically generated from existing planning records; edit the source record to update its deadline.</p><div class="planner-mini-list">'+(deadlines.length?deadlines.slice(0,12).map(x=>'<button data-open-view="'+esc(x.view)+'" data-open-id="'+esc(x.id)+'"><span>'+esc(x.label)+'</span><small>'+esc(x.kind)+' · '+dateLabel(x.date)+'</small>'+statusBadge(x.date<todayISO()?"Overdue":x.date===todayISO()?"Due today":"Upcoming")+'</button>').join(""):empty("No outstanding dated actions."))+'</div></section>'+
    '<div class="planner-overview-grid">'+
      '<section class="planner-card"><div class="planner-card-head"><h3>Next priorities</h3><button data-jump="tasks">View checklist →</button></div>'+
      (recentTasks.length?'<div class="planner-mini-list">'+recentTasks.map(t=>'<button data-open-view="tasks" data-open-id="'+esc(t.id)+'"><span>'+esc(t.title)+'</span><small>'+dateLabel(t.dueDate)+' · '+esc(t.owner||"Unassigned")+'</small>'+statusBadge(t.status)+'</button>').join("")+'</div>':empty("Add your first planning task."))+'</section>'+
      '<section class="planner-card"><div class="planner-card-head"><h3>Open decisions</h3><button data-jump="decisions">Decision log →</button></div>'+
      (decisions.length?'<div class="planner-mini-list">'+decisions.map(d=>'<button data-open-view="decisions" data-open-id="'+esc(d.id)+'"><span>'+esc(d.title)+'</span><small>'+dateLabel(d.dueDate)+'</small>'+statusBadge(d.status)+'</button>').join("")+'</div>':empty("No open decisions."))+'</section>'+
      '<section class="planner-card"><div class="planner-card-head"><h3>Wedding essentials</h3><button data-jump="expenses">Manage expenses →</button></div>'+
      (essentials.length?'<div class="planner-mini-list">'+essentials.map(item=>'<button data-open-view="expenses" data-open-id="'+esc(item.id)+'"><span>'+esc(item.name)+'</span><small>'+esc(item.category)+' · balance '+money.format(expenseBalance(item))+'</small>'+statusBadge(item.status)+'</button>').join("")+'</div>':empty("Add rings, attire, souvenirs and other wedding essentials."))+'</section>'+
      '<section class="planner-card planner-budget-card"><div class="planner-card-head"><h3>Budget position</h3><button data-jump="budget">Open budget →</button></div>'+
      '<div class="planner-budget-lines"><div><span>Total budget</span><strong>'+money.format(db.settings.budget)+'</strong></div><div><span>Suppliers</span><strong>'+money.format(supplierCommitted)+'</strong></div><div><span>Wedding expenses</span><strong>'+money.format(personalCommitted)+'</strong></div><div><span>Paid so far</span><strong>'+money.format(paid)+'</strong></div></div>'+
      '<div class="planner-progress"><i style="width:'+Math.min(100,Math.max(0,committed/Math.max(1,num(db.settings.budget))*100))+'%"></i></div></section>'+
      '<section class="planner-card"><div class="planner-card-head"><h3>Wedding setup</h3><button data-jump="settings">Edit setup →</button></div><dl class="planner-definition"><div><dt>Date</dt><dd>'+dateLabel(db.settings.date)+'</dd></div><div><dt>Ceremony</dt><dd>'+esc(db.settings.ceremony||"—")+'</dd></div><div><dt>Venue</dt><dd>'+esc(db.settings.venue||"—")+'</dd></div><div><dt>Budget</dt><dd>'+money.format(db.settings.budget)+'</dd></div></dl></section>'+
    '</div>';
  bindJumps();
}
function bindJumps(){
  root.querySelectorAll("[data-jump]").forEach(b=>b.addEventListener("click",()=>switchPlanner(b.dataset.jump)));
  root.querySelectorAll("[data-new-view]").forEach(b=>b.addEventListener("click",()=>{
    selectedId=null;
    recordModalOpen=true;
    switchPlanner(b.dataset.newView,false);
  }));
  root.querySelectorAll("[data-open-view]").forEach(b=>b.addEventListener("click",()=>{
    selectedId=b.dataset.openId;
    recordModalOpen=true;
    switchPlanner(b.dataset.openView,false);
  }));
}

function renderSettings() {
  root.innerHTML=header("Event Setup","These values drive countdowns, capacity planning and budget summaries.")+
  '<div class="planner-card planner-settings-card"><form id="planner-settings-form" class="planner-form-grid">'+
  formField("date","Wedding date","date",db.settings.date,true)+
  formField("budget","Total budget (PHP)","number",db.settings.budget,true)+
  formField("guestTarget","Target maximum guests","number",db.settings.guestTarget,false)+
  formField("ceremony","Ceremony / event type","text",db.settings.ceremony,true)+
  formField("venue","Wedding venue","text",db.settings.venue,false)+
  formField("city","City / municipality","text",db.settings.city,false)+
  formField("rsvpMode","Guest confirmation","select",db.settings.rsvpMode||"Both",true,["Both","Messenger only","Website only"])+
  formField("rsvpDeadline","RSVP deadline (inclusive, Philippine time)","date",db.settings.rsvpDeadline||"")+
  formField("dateConfirmed","Wedding date status","select",db.settings.dateConfirmed?"Confirmed":"Tentative",true,["Tentative","Confirmed"])+
  formField("venueConfirmed","Venue status","select",db.settings.venueConfirmed?"Confirmed":"Tentative",true,["Tentative","Confirmed"])+
  '<div class="planner-field planner-field-wide"><label for="f-notes">Planning notes</label><textarea id="f-notes" name="notes" rows="4">'+esc(db.settings.notes||"")+'</textarea></div>'+
  '<div class="planner-form-actions planner-field-wide"><button class="button primary" type="submit">Save event setup</button><span id="planner-settings-msg" role="status" aria-live="polite"></span></div></form></div>'+
  '<section class="planner-card studio-related"><div><h3>Website images</h3><p>Manage all homepage, invitation and attire images in one place.</p></div><button class="button outlined" data-jump="visuals">Open image manager →</button></section>';
  bindJumps();
  root.querySelector("#planner-settings-form").addEventListener("submit",async e=>{
    e.preventDefault();const fd=new FormData(e.currentTarget);
    if(fd.get("rsvpDeadline")&&fd.get("date")&&fd.get("rsvpDeadline")>fd.get("date")){alert("RSVP deadline must be on or before the wedding date.");return;}
    if(fd.get("venueConfirmed")==="Confirmed"&&!String(fd.get("venue")||"").trim()){alert("Enter a venue before confirming it.");return;}
    db.settings={...db.settings,date:fd.get("date"),budget:num(fd.get("budget")),guestTarget:num(fd.get("guestTarget")),ceremony:String(fd.get("ceremony")||""),venue:String(fd.get("venue")||""),city:String(fd.get("city")||""),rsvpMode:String(fd.get("rsvpMode")||"Both"),rsvpDeadline:String(fd.get("rsvpDeadline")||""),dateConfirmed:fd.get("dateConfirmed")==="Confirmed",venueConfirmed:fd.get("venueConfirmed")==="Confirmed",notes:String(fd.get("notes")||"")};
    const msg=root.querySelector("#planner-settings-msg"),button=e.currentTarget.querySelector('button[type="submit"]');
    if(button?.disabled)return;
    const original=button?.textContent;
    if(button){button.disabled=true;button.textContent="Saving…";button.setAttribute("aria-busy","true");}
    msg.textContent="Saving…";msg.dataset.feedback="pending";
    try{
      const ok=await save();
      if(msg.isConnected){msg.textContent=ok?(remoteActive?"Changes saved.":"Saved locally."):"Not saved. Please retry.";msg.dataset.feedback=ok?"saved":"error";}
    }finally{if(button){button.disabled=false;button.textContent=original;button.removeAttribute("aria-busy");}}
    updateToolbar();
  });
}

function renderGuestGuide(){
  const guide=db.settings.guestGuide||{};
  root.innerHTML=header(
    "Guest Guide",
    "Everything invited guests should know before the wedding. These details are published to the private invitation experience."
  )+
  '<section class="planner-card planner-guest-guide-card">'+
    '<form id="planner-guest-guide-form" class="planner-form-grid">'+
      formField("attire","Dress code / attire","textarea",guide.attire||"",false)+
      formField("whatToWear","What to wear","textarea",guide.whatToWear||"",false)+
      formField("whatToBring","What to bring","textarea",guide.whatToBring||"",false)+
      formField("preparation","Things to prepare beforehand","textarea",guide.preparation||"",false)+
      formField("arrival","Arrival time / when to be there","textarea",guide.arrival||"",false)+
      formField("venueInstructions","Venue instructions","textarea",guide.venueInstructions||"",false)+
      formField("transportParking","Parking / transport instructions","textarea",guide.transportParking||"",false)+
      formField("reminders","Important reminders","textarea",guide.reminders||"",false)+
      formField("contact","Who to contact on the day","textarea",guide.contact||"",false)+
      '<div class="planner-form-actions planner-field-wide"><button class="button primary" type="submit">Save guest guide</button><span id="planner-guest-guide-msg" role="status" aria-live="polite"></span></div>'+
    '</form>'+
  '</section>';
  root.insertAdjacentHTML("beforeend",'<section class="planner-card studio-related"><div><h3>Attire images &amp; wedding colors</h3><p>Change outfit examples, the color palette and guest guide cover in Website images.</p></div><button class="button outlined" data-jump="visuals">Open image manager →</button></section>');
  bindJumps();
  root.querySelector("#planner-guest-guide-form")?.addEventListener("submit",async e=>{
    e.preventDefault();
    const fd=new FormData(e.currentTarget);
    db.settings={
      ...db.settings,
      guestGuide:{
        attire:String(fd.get("attire")||"").trim(),
        whatToWear:String(fd.get("whatToWear")||"").trim(),
        whatToBring:String(fd.get("whatToBring")||"").trim(),
        preparation:String(fd.get("preparation")||"").trim(),
        arrival:String(fd.get("arrival")||"").trim(),
        venueInstructions:String(fd.get("venueInstructions")||"").trim(),
        transportParking:String(fd.get("transportParking")||"").trim(),
        reminders:String(fd.get("reminders")||"").trim(),
        contact:String(fd.get("contact")||"").trim()
      }
    };
    const msg=root.querySelector("#planner-guest-guide-msg"),button=e.currentTarget.querySelector('button[type="submit"]');
    if(button?.disabled)return;
    const original=button?.textContent;
    if(button){button.disabled=true;button.textContent="Saving…";button.setAttribute("aria-busy","true");}
    msg.textContent="Saving…";msg.dataset.feedback="pending";
    try{
      const ok=await save();
      if(msg.isConnected){msg.textContent=ok?(remoteActive?"Changes saved.":"Saved locally."):"Not saved. Please retry.";msg.dataset.feedback=ok?"saved":"error";}
    }finally{if(button){button.disabled=false;button.textContent=original;button.removeAttribute("aria-busy");}}
    updateToolbar();
  });
}

function formField(name,label,type,value,required=false,options=null) {
  const req=required?" required":"";
  if(type==="select"){
    return '<div class="planner-field"><label for="f-'+name+'">'+esc(label)+(required?' *':'')+'</label><select id="f-'+name+'" name="'+name+'"'+req+'>'+options.map(o=>'<option value="'+esc(o)+'"'+(String(value??"")===String(o)?' selected':'')+'>'+esc(o||"Select…")+'</option>').join("")+'</select></div>';
  }
  if(type==="textarea") return '<div class="planner-field planner-field-wide"><label for="f-'+name+'">'+esc(label)+(required?' *':'')+'</label><textarea id="f-'+name+'" name="'+name+'" rows="3"'+req+'>'+esc(value||"")+'</textarea></div>';
  const extra=type==="number"?' min="0" step="'+(["seats","confirmed","quantity","guestTarget","capacity","checkedIn"].includes(name)?"1":"0.01")+'"':'';
  return '<div class="planner-field"><label for="f-'+name+'">'+esc(label)+(required?' *':'')+'</label><input id="f-'+name+'" name="'+name+'" type="'+type+'" value="'+esc(value??"")+'"'+extra+req+' /></div>';
}

function defaultRecord(view){
  if(view==="guests") return {name:"",side:"Shared",seats:1,rsvp:"Pending",confirmed:0,invitationSentDate:"",invitationChannel:"",followUpDate:"",relationship:"",priority:"",table:"",contact:"",notes:"",archived:false};
  if(view==="contributions") return {name:"",fund:"Civil",contributor:"Angela",direction:"Deposit",amount:0,transactionDate:todayISO(),receiptLink:"",notes:"",archived:false};
  if(view==="tables") return {name:"",capacity:8,notes:"",archived:false};
  if(view==="vendors") return {name:"",category:categories[0],contact:"",package:"",quote:0,agreed:0,status:"To inquire",reserveBy:"",notes:"",archived:false};
  if(view==="expenses") return {name:"",category:"Rings",forWho:"Both",purchaseType:"Buy",quantity:1,unitCost:0,expectedCost:0,actualCost:0,paid:0,status:"Researching",dueDate:"",pickupDate:"",supplier:"",link:"",notes:"",archived:false};
  if(view==="tasks") return {title:"",workstream:"",owner:"Both",dueDate:"",priority:"Medium",status:"Not started",notes:"",archived:false};
  if(view==="timeline") return {time:"",title:"",location:"",owner:"",status:"Draft",notes:"",archived:false};
  if(view==="decisions") return {title:"",owner:"Both",dueDate:"",status:"Open",decision:"",notes:"",archived:false};
  return {};
}
function recordValue(view,field,val){
  if(["seats","confirmed","quote","agreed","quantity","unitCost","expectedCost","actualCost","paid","amount","capacity","checkedIn"].includes(field)) return num(val);
  return String(val??"").trim();
}
function cellValue(field,val,record=null){
  if(field==="balance") return money.format(expenseBalance(record||{}));
  if(field==="forecastTreatment")return esc(val||"Include");
  if(field==="checkedIn"||field==="confirmed"||field==="seats"||field==="capacity")return esc(num(val));
  if(["quote","agreed","amount","unitCost","expectedCost","actualCost","paid"].includes(field)) return money.format(num(val));
  if(["dueDate","reserveBy","pickupDate","invitationSentDate","followUpDate","transactionDate","quoteValidUntil"].includes(field)) return dateLabel(val);
  if(["status","rsvp","priority"].includes(field)) return statusBadge(val);
  return esc(val||"—");
}

function renderEntity(view) {
  const schema=schemas[view], allRecords=db[schema.collection]||[];
  const financeSection=["vendors","expenses","contributions"].includes(view);
  const records=showArchived ? allRecords : active(allRecords);
  if(view==="timeline")records.sort((a,b)=>String(a.time||"99:99").localeCompare(String(b.time||"99:99")));
  const selected=allRecords.find(r=>r.id===selectedId)||null;
  const projection=view==="guests"?approvedProjection():null;
  const legacy=approvedVenueState.status==="legacy";
  const fields=view==="guests"&&!legacy?schema.fields.filter(f=>f[0]!=="table"):schema.fields;
  const filtered=records.filter(r=>(JSON.stringify(r)+(view==="guests"&&projection?approvedLocation(r,projection):"")).toLowerCase().includes(search.toLowerCase())&&(view!=="guests"||guestMatchesFilter(r,guestFilter)));
  const guestSummary=view==="guests"?guestAttendanceSummary(db.guests):null;
  const seating=legacy&&["guests","tables"].includes(view)?seatingSummary(db.guests,db.tables):null;
  const ledger=view==="contributions"?contributionTotals(db.contributions):null;
  const comparisons=view==="vendors"?supplierComparison(db.vendors):null;
  const formRec=selected||defaultRecord(view);
  const editorTitle=selected?esc((selected.name||selected.title||selected.role||schema.singular)):"Add "+esc(schema.singular);

  root.innerHTML=header(schema.title,schema.subtitle,
      "<button class='button outlined planner-compact' id='planner-archived-toggle'>"+(showArchived?"Hide archived":"Show archived")+"</button>"+
      "<button class='button primary planner-compact' id='planner-new'>+ New "+esc(schema.singular)+"</button>"+
      (view==="guests"?((remoteActive?"<button class='button outlined planner-compact' id='planner-refresh-guests'>Refresh attendance</button>":"")+(organizerRole==="owner"?"<button class='button outlined planner-compact' id='planner-invitation-manage'>Invitations &amp; photo cleanup</button>":"")):""))+
    (financeSection?financeTabs(view):"")+
    (comparisons?'<section class="planner-card"><div class="planner-card-head"><h3>Quotation comparison</h3></div><p class="planner-muted">Compare suppliers within each category. Mark alternative quotations Comparison only to exclude their unpaid costs from the forecast. Confirm package inclusions before selecting a supplier.</p>'+(comparisons.length?comparisons.map(group=>'<h4>'+esc(group.category)+'</h4><div class="planner-table-wrap"><table class="planner-table"><thead><tr><th>Supplier</th><th>Quote</th><th>Package</th><th>Valid until</th><th>Contract</th><th>Budget</th></tr></thead><tbody>'+group.options.map(v=>'<tr><td><button data-open-view="vendors" data-open-id="'+esc(v.id)+'">'+esc(v.name)+'</button></td><td>'+(num(v.quote)>0?money.format(v.quote):"Not quoted")+'</td><td>'+esc(v.package||"—")+'</td><td>'+dateLabel(v.quoteValidUntil)+'</td><td>'+esc(v.contractStatus||"—")+'</td><td>'+esc(v.forecastTreatment||"Include")+'</td></tr>').join("")+'</tbody></table></div>').join(""):empty("Add supplier quotations to compare."))+'</section>':"")+
    (ledger?'<p class="planner-muted">Historical actual deposits minus withdrawals. These are not current cash on hand and are not added to the manual funding balance or counted as expenses. Reconcile cash available separately.</p><div class="planner-metrics compact">'+["Civil","Garden"].map(f=>metric(f+" net contributions",money.format(ledger[f].net),"Angela "+money.format(ledger[f].Angela)+" · Joseph "+money.format(ledger[f].Joseph)+" · Other "+money.format(ledger[f].Other))).join("")+"</div>":"")+
    (seating?'<section class="planner-card"><div class="planner-card-head"><h3>Seating &amp; check-in</h3><button data-jump="'+(view==="tables"?"guests":"tables")+'">'+(view==="tables"?"Back to guests":"Manage tables")+'</button></div><div class="planner-metrics compact">'+metric("Confirmed / capacity",seating.confirmed+" / "+seating.capacity,"Registered tables")+metric("Unassigned confirmed",seating.unassigned,seating.unknownTable+" at unknown tables")+metric("Checked in",seating.checkedIn,seating.checkInMismatch+" parties with attendance mismatch")+metric("Dietary notes",seating.dietary,"Confirmed parties, not individual meals")+'</div><div class="planner-table-wrap"><table class="planner-table"><thead><tr><th>Table</th><th>Capacity</th><th>Reserved</th><th>Confirmed</th><th>Checked in</th><th>Capacity warning</th></tr></thead><tbody>'+seating.groups.map(t=>'<tr><td>'+esc(t.name)+'</td><td>'+t.capacity+'</td><td>'+t.reserved+'</td><td>'+t.confirmed+'</td><td>'+t.checkedIn+'</td><td>'+esc(t.confirmed>t.capacity?"Confirmed over capacity":t.reserved>t.capacity?"Reserved over capacity":"Within capacity")+'</td></tr>').join("")+'</tbody></table></div></section>':"")+
    (view==="guests"?(approvedSeatingCard(projection)||seatingNotice()):"")+
    (guestSummary?'<div class="planner-metrics compact">'+metric("Invited parties",guestSummary.parties,guestSummary.seats+" seats reserved")+metric("Confirmed seats",guestSummary.confirmed,guestSummary.pending+" pending · "+guestSummary.maybe+" maybe")+metric("Invitations marked sent",guestSummary.sent,(guestSummary.parties-guestSummary.sent)+" not yet marked sent")+metric("Follow-up parties",guestSummary.followups,guestSummary.declined+" seats declined")+"</div>":"")+
    '<section class="planner-list-card planner-list-card-full"><div class="planner-list-tools"><input type="search" id="planner-search" placeholder="Search '+esc(schema.title.toLowerCase())+'" value="'+esc(search)+'" />'+(view==="guests"?'<label for="guest-filter">Filter</label><select id="guest-filter">'+["All","Unsent","Sent","Follow up","Pending","Yes","Maybe","No","Dietary notes","Not checked in"].map(x=>'<option'+(guestFilter===x?' selected':'')+'>'+esc(x)+'</option>').join("")+'</select>':"")+'<span>'+filtered.length+' matching</span></div>'+
      (filtered.length?'<div class="planner-table-wrap"><table class="planner-table"><thead><tr>'+schema.columns.map(c=>'<th>'+esc(c[1])+'</th>').join("")+'</tr></thead><tbody>'+
        filtered.map(r=>'<tr data-record="'+esc(r.id)+'">'+schema.columns.map(c=>'<td>'+(view==="guests"&&c[0]==="table"&&!legacy?esc(approvedLocation(r,projection)):cellValue(c[0],r[c[0]],r))+'</td>').join("")+'</tr>').join("")+
      '</tbody></table></div>':empty("Create the first "+schema.singular+" using + New "+schema.singular+"."))+
    '</section>'+
    '<dialog class="planner-record-modal" id="planner-record-modal" aria-labelledby="planner-record-modal-title">'+
      '<section class="planner-editor-card planner-modal-card">'+
        '<div class="planner-editor-head planner-modal-head"><div><span class="eyebrow">'+(selected?'EDIT RECORD':'NEW RECORD')+'</span><h3 id="planner-record-modal-title">'+editorTitle+'</h3></div>'+
          '<div class="planner-modal-head-actions">'+
            (selected?(selected.archived?'<button type="button" class="planner-link-restore" id="planner-restore">Restore</button>':'<button type="button" class="planner-link-danger" id="planner-archive">Archive</button>'):'')+
            '<button type="button" class="planner-modal-close" id="planner-modal-close" aria-label="Close">×</button>'+
          '</div>'+
        '</div>'+
        '<form id="planner-entity-form" class="planner-form-grid">'+fields.map(f=>formField(f[0],f[1],f[2],formRec[f[0]],f[3],f[4])).join("")+
          '<div class="planner-form-actions planner-field-wide"><button class="button primary" type="submit">'+(selected?'Save changes':'Add '+esc(schema.singular))+'</button><button class="button subtle" type="button" id="planner-cancel">Cancel</button></div>'+
        '</form>'+
        (view==="guests"&&selected&&!selected.archived?'<div id="guest-venue-seat-panel" class="planner-field-wide"><p>Loading venue draft seating…</p></div>':"")+
      '</section>'+
    '</dialog>';

  const modal=root.querySelector("#planner-record-modal");
  const closeModal=()=>{
    recordModalOpen=false;
    selectedId=null;
    if(modal?.open)modal.close();
    renderEntity(view);
  };

  root.querySelector("#planner-new").addEventListener("click",()=>{
    selectedId=null;
    recordModalOpen=true;
    renderEntity(view);
  });
  root.querySelector("#planner-invitation-manage")?.addEventListener("click",()=>switchPlanner("photos"));
  root.querySelector("#planner-refresh-guests")?.addEventListener("click",async()=>{
    const button=root.querySelector("#planner-refresh-guests");if(button?.disabled)return;
    const original=button?.textContent;if(button){button.disabled=true;button.textContent="Refreshing…";}
    try{db.guests=await plannerFirestore.refreshGuests();if(currentView==="guests"&&await refreshApprovedSeating()&&currentView==="guests")renderEntity(view)}catch(error){alert("Could not refresh attendance. Save pending changes and try again. "+(error?.message||""))}finally{if(button){button.disabled=false;button.textContent=original;}}
  });
  root.querySelector("#guest-filter")?.addEventListener("change",e=>{guestFilter=e.target.value;selectedId=null;recordModalOpen=false;renderEntity(view)});
  root.querySelector("#planner-archived-toggle").addEventListener("click",()=>{
    showArchived=!showArchived;
    selectedId=null;
    recordModalOpen=false;
    renderEntity(view);
  });
  root.querySelector("#planner-search").addEventListener("input",e=>{
    search=e.target.value;
    renderEntity(view);
    const box=root.querySelector("#planner-search");
    if(box){box.focus();box.setSelectionRange(box.value.length,box.value.length)}
  });
  root.querySelectorAll("[data-record]").forEach(row=>row.addEventListener("click",()=>{
    selectedId=row.dataset.record;
    recordModalOpen=true;
    renderEntity(view);
  }));

  if(modal && recordModalOpen){
    modal.showModal();
    modal.addEventListener("cancel",e=>{e.preventDefault();closeModal()});
    modal.addEventListener("click",e=>{if(e.target===modal)closeModal()});
    root.querySelector("#planner-modal-close")?.addEventListener("click",closeModal);
    root.querySelector("#planner-cancel")?.addEventListener("click",closeModal);
    const venuePanel=root.querySelector("#guest-venue-seat-panel");if(venuePanel&&selected)void renderGuestVenueSeats(venuePanel,selected);
  }

  root.querySelector("#planner-entity-form")?.addEventListener("submit",e=>{
    e.preventDefault();if(!e.currentTarget.reportValidity())return;
    const fd=new FormData(e.currentTarget), record={...(selected||defaultRecord(view))};
    if(view==="tables"&&approvedVenueState.status!=="legacy"){alert("Configure furniture in Venue & seating.");return;}
    fields.forEach(f=>record[f[0]]=recordValue(view,f[0],fd.get(f[0])));
    if(view==="guests"){
      if(record.followUpDate&&record.invitationSentDate&&record.followUpDate<record.invitationSentDate){alert("Follow-up cannot be before the sent date.");return;}
      if(!Number.isInteger(record.seats)||record.seats<1||record.seats>30){alert("Enter 1 to 30 seats per invitation.");return;}
      record.confirmed=record.rsvp==="Yes"?Math.min(record.seats,Math.max(1,Math.trunc(num(record.confirmed||record.seats)))):0;
    }
    if(view==="contributions"&&(!(record.amount>0)||!record.transactionDate||record.transactionDate>todayISO())){alert("Enter a positive amount and an actual transaction date no later than today.");return;}
    if(view==="tables"){
      if(!Number.isInteger(record.capacity)||record.capacity<1||record.capacity>500){alert("Enter a capacity from 1 to 500.");return;}
      if(active(db.tables).some(t=>t.id!==selected?.id&&t.name.trim().toLowerCase()===record.name.trim().toLowerCase())){alert("A table with this name already exists.");return;}
      if(selected&&selected.name!==record.name&&active(db.guests).some(g=>String(g.table||"").trim().toLowerCase()===selected.name.trim().toLowerCase())){alert("Reassign guests before renaming this table.");return;}
    }
    if(view==="guests"&&(!selected||num(record.checkedIn)!==num(selected.checkedIn))&&(!Number.isInteger(record.checkedIn)||record.checkedIn<0||record.checkedIn>record.confirmed)){alert("Check-in count must be between zero and confirmed attendance.");return;}
    if(view==="vendors"&&record.forecastTreatment==="Comparison only"&&(record.status==="Booked"||(selected&&vendorScheduled(selected)>0))){alert("Booked suppliers or suppliers with outstanding scheduled payments must stay included in the budget. Resolve the payment schedule first.");return;}
    if(view==="vendors"&&record.forecastTreatment!=="Comparison only")ensureBudgetCategory(record.category);
    if(view==="expenses"){
      record.quantity=Math.max(1,num(record.quantity)||1);
      record.unitCost=Math.max(0,num(record.unitCost));
      record.expectedCost=Math.max(0,num(record.expectedCost));
      if(!record.expectedCost && record.unitCost) record.expectedCost=record.quantity*record.unitCost;
      record.actualCost=Math.max(0,num(record.actualCost));
      record.paid=Math.max(0,num(record.paid));
      ensureBudgetCategory(record.category);
    }
    if(selected){
      if(selected.archived)return;
      Object.assign(selected,record);
    }else{
      record.id=uid(view.slice(0,2));
      db[schema.collection].push(record);
    }
    recordModalOpen=false;
    selectedId=null;
    save();
    renderEntity(view);
    updateToolbar();
  });

  const archive=root.querySelector("#planner-archive");
  if(archive) archive.addEventListener("click",()=>{
    if(view==="tables"&&active(db.guests).some(g=>String(g.table||"").trim().toLowerCase()===selected.name.trim().toLowerCase())){alert("Reassign guests before archiving this table.");return;}
    if(!confirm("Archive this "+schema.singular+"? "+((view==="vendors"||view==="expenses")?"Future costs will be removed from forecasts, but recorded payments will remain in spending totals.":"It will be excluded from active summaries but kept in the exported backup.")))return;
    selected.archived=true;
    recordModalOpen=false;
    selectedId=null;
    save();
    renderEntity(view);
    updateToolbar();
  });
  const restore=root.querySelector("#planner-restore");
  if(restore) restore.addEventListener("click",()=>{
    if(view==="tables"&&active(db.tables).some(t=>t.id!==selected.id&&t.name.trim().toLowerCase()===selected.name.trim().toLowerCase())){alert("A table with that name already exists.");return;}
    selected.archived=false;
    recordModalOpen=false;
    selectedId=null;
    save();
    renderEntity(view);
    updateToolbar();
  });
  if(selected?.archived){
    root.querySelectorAll("#planner-entity-form input,#planner-entity-form select,#planner-entity-form textarea,#planner-entity-form button").forEach(x=>x.disabled=true);
  }
  if(financeSection)bindFinanceTabs();
  bindJumps();
}
function renderBudget() {
  const vendorOptions=active(db.vendors).filter(v=>v.status!=="Cancelled"&&v.forecastTreatment!=="Comparison only");
  const filtered=active(db.payments).filter(p=>JSON.stringify(p).toLowerCase().includes(search.toLowerCase()));
  const selected=active(db.payments).find(p=>p.id===selectedId)||null;
  const prefill=vendorOptions.find(v=>v.id===paymentVendorPrefill);
  const payment=selected||{vendorId:prefill?.id||"",description:prefill?"Payment to "+prefill.name:"",amount:0,dueDate:"",status:"Planned",paidDate:"",method:"",notes:"",archived:false};
  const expenseOptions=active(db.expenses);
  const allocated=db.budgetCategories.reduce((s,c)=>s+num(c.allocated),0);
  const supplierCommitted=vendorCommitted(), personalCommitted=expenseCommitted();
  const committed=totalCommitted(), paid=totalPaid();
  const upcoming=upcomingFinance();
  const today=todayISO();
  const overdue=upcoming.filter(x=>x.dueDate<today);
  const funding=fundingPlan(db.settings,committed,paid,upcoming,today);
  const insight=budgetIntelligence(db,committed,paid,vendorForecast,expenseForecast,confirmedSeats());
  const ledger=contributionTotals(db.contributions);
  const gardenGoal=Math.max(0,num(db.settings.gardenSavingsTarget));
  const gardenSaved=Math.max(0,num(db.settings.gardenSavingsSaved));
  const gardenRemaining=Math.max(0,gardenGoal-gardenSaved);
  const gardenProgress=gardenGoal?Math.min(100,Math.round(gardenSaved/gardenGoal*100)):0;

  root.innerHTML=header(
      "Budget & Spending",
      "One financial hub for category budgets, supplier commitments, direct expenses and payments.",
      "<button class='button outlined planner-compact' data-new-view='vendors'>+ Supplier</button> <button class='button outlined planner-compact' data-new-view='expenses'>+ Direct expense</button> <button class='button primary planner-compact' id='planner-new-payment'>+ Record payment</button>"
    )+
    financeTabs("budget")+
    '<section class="planner-card"><div class="planner-card-head"><h3>Actual contribution history</h3><button data-jump="contributions">Manage ledger →</button></div><div class="planner-metrics compact">'+metric("Civil net contributions",money.format(ledger.Civil.net),"Recorded deposits less withdrawals")+metric("Garden net contributions",money.format(ledger.Garden.net),"Separate future fund")+"</div><p>Historical contributions are not the same as cash available today. Update the funding plan using your reconciled cash balance.</p></section>"+
    '<div class="planner-metrics compact">'+metric("Civil wedding budget",money.format(db.settings.budget),"Current wedding plan")+metric("Allocated",money.format(allocated),(allocated===num(db.settings.budget)?"Balanced":"Difference "+money.format(db.settings.budget-allocated)))+metric("Projected cost",money.format(committed),"Agreed costs or quotes + direct expenses")+metric("Paid",money.format(paid),"Recorded wedding spending")+metric("Remaining to pay",money.format(Math.max(0,committed-paid)),"Projected cost less paid")+metric("Budget headroom",money.format(num(db.settings.budget)-committed),"Negative means over budget")+'</div>'+
    '<section class="planner-card"><div class="planner-card-head"><h3>Budget intelligence</h3><span>Forecast analysis</span></div><div class="planner-metrics compact">'+metric("Booked / ordered balance",money.format(insight.firm),"Unpaid committed costs")+metric("Estimated balance",money.format(insight.estimated),"Unpaid costs not yet booked or ordered")+metric("Contingency remaining",money.format(insight.reserveRemaining),"Allocation less projected contingency costs")+metric("Headroom after reserve",insight.budget?money.format(insight.headroom):"Set budget","Forecast plus unused contingency")+metric("Cost per target guest",insight.targetCost===null?"Set guest target":money.format(insight.targetCost))+metric("Cost per confirmed guest",insight.confirmedCost===null?"No confirmed guests":money.format(insight.confirmedCost))+'</div>'+(insight.unallocated>0?'<p class="planner-muted">Warning: '+money.format(insight.unallocated)+' in projected costs has no matching budget category or belongs to an orphan payment. Review allocations; the overall forecast still includes it.</p>':"")+'<p class="planner-muted">Contingency is a reserve, not an extra transaction. Only the unused allocation is deducted from budget headroom.</p></section>'+
    '<section class="planner-card"><div class="planner-card-head"><h3>Civil wedding cash-flow plan</h3><span>Forecast only</span></div>'+
    '<p class="planner-muted">Enter cash currently reserved for unpaid civil-wedding costs. Monthly contributions are assumed to arrive on the first day of each future month; they are not counted as paid or saved until you update cash on hand. Undated balances are shown separately.</p>'+
    (organizerRole==="owner"||organizerRole==="local"?'<form id="civil-funding-form" class="planner-form-grid">'+
    formField("civilCashAvailable","Cash available today (PHP)","number",db.settings.civilCashAvailable??"",true)+
    formField("civilMonthlyAngela","Angela monthly contribution (PHP)","number",num(db.settings.civilMonthlyAngela))+
    formField("civilMonthlyJoseph","Joseph monthly contribution (PHP)","number",num(db.settings.civilMonthlyJoseph))+
    '<div class="planner-form-actions planner-field-wide"><button class="button primary" type="submit">Save funding plan</button></div></form>':"")+
    (funding.known?'<div class="planner-metrics compact">'+metric("Cash available",money.format(funding.cash))+metric("Monthly contributions",money.format(funding.monthly))+metric("Unscheduled / undated",money.format(funding.undated),"Not in monthly cash-flow table")+metric("Funding gap",funding.wedding?money.format(funding.gap):"Set wedding date",funding.wedding?"Remaining cost less cash and planned contributions":"")+'</div>'+
    '<p class="planner-muted">'+(funding.monthlyNeeded===null?"No future contribution months before the wedding date.":"Combined monthly target to cover all projected costs: "+money.format(funding.monthlyNeeded))+'</p>'+
    '<div class="planner-table-wrap"><table class="planner-table"><thead><tr><th>Month</th><th>Planned contributions</th><th>Dated payments</th><th>Projected cash</th></tr></thead><tbody>'+
    funding.rows.map(x=>'<tr><td>'+esc(x.month)+'</td><td>'+money.format(x.incoming)+'</td><td>'+money.format(x.outgoing)+'</td><td>'+money.format(x.balance)+(x.balance<0?" · Shortfall":"")+'</td></tr>').join("")+'</tbody></table></div>':
    '<p class="planner-muted">Enter current cash available to calculate funding needs. No savings amount is assumed.</p>')+'</section>'+
    '<section class="planner-card planner-savings-card"><div class="planner-card-head"><div><span class="eyebrow">FUTURE PLAN</span><h3>Garden Wedding Fund</h3></div>'+(organizerRole==="owner"||organizerRole==="local"?'<button type="button" id="garden-savings-edit">Update savings</button>':"")+'</div>'+
      '<p class="planner-muted">Kept separate from the civil-wedding budget so saving for the future garden celebration does not count as current wedding spending.</p>'+
      '<div class="planner-savings-values"><div><span>Saved</span><strong>'+money.format(gardenSaved)+'</strong></div><div><span>Goal</span><strong>'+(gardenGoal?money.format(gardenGoal):"Set a goal")+'</strong></div><div><span>Still needed</span><strong>'+money.format(gardenRemaining)+'</strong></div></div>'+
      '<div class="planner-progress planner-savings-progress"><i style="width:'+gardenProgress+'%"></i></div>'+
      (db.settings.gardenSavingsNotes?'<p class="planner-savings-note">'+esc(db.settings.gardenSavingsNotes)+'</p>':"")+
    '</section>'+
    '<div class="planner-budget-layout"><section class="planner-card"><div class="planner-card-head"><h3>Category allocation</h3><span>Editable</span></div><div class="planner-allocation-list">'+
      db.budgetCategories.map(c=>'<label><span>'+esc(c.name)+'<small> · projected '+money.format(categoryForecast(c.name))+' · paid '+money.format(categoryPaid(c.name))+' · '+(num(c.allocated)-categoryForecast(c.name)<0?"over by ":"left ")+money.format(Math.abs(num(c.allocated)-categoryForecast(c.name)))+'</small></span><input type="number" min="0" step="0.01" value="'+num(c.allocated)+'" data-budget-id="'+esc(c.id)+'" /></label>').join("")+
      '</div><div class="planner-allocation-total"><span>Allocation total</span><strong>'+money.format(allocated)+'</strong></div></section>'+
      '<section class="planner-card"><div class="planner-card-head"><h3>Projected spending</h3><span>'+money.format(committed)+'</span></div>'+
        '<div class="planner-budget-lines"><div><span>Suppliers</span><strong>'+money.format(supplierCommitted)+'</strong></div><div><span>Direct expenses</span><strong>'+money.format(personalCommitted)+'</strong></div></div>'+
        '<div class="planner-card-head planner-subhead"><h3>Direct expenses</h3><button data-jump="expenses">Manage expenses →</button></div><div class="planner-mini-list">'+
        (expenseOptions.length?expenseOptions.slice(0,6).map(x=>'<button data-open-view="expenses" data-open-id="'+esc(x.id)+'"><span>'+esc(x.name)+'</span><small>'+esc(x.category)+'</small><strong>'+money.format(expenseForecast(x))+'</strong></button>').join(""):'<p>No direct wedding expenses yet.</p>')+
      '</div></section></div>'+
    '<section class="planner-card"><div class="planner-card-head"><h3>Supplier balances</h3><button data-jump="vendors">Manage suppliers →</button></div>'+
      (vendorOptions.length?'<div class="planner-table-wrap"><table class="planner-table"><thead><tr><th>Supplier</th><th>Forecast</th><th>Paid</th><th>Remaining</th><th>Not scheduled</th><th>Action</th></tr></thead><tbody>'+
      vendorOptions.map(v=>{const forecast=vendorForecast(v),paid=vendorPaid(v),balance=Math.max(0,forecast-paid);return '<tr><td><button data-open-view="vendors" data-open-id="'+esc(v.id)+'">'+esc(v.name)+'</button></td><td>'+money.format(forecast)+'</td><td>'+money.format(paid)+'</td><td>'+money.format(balance)+'</td><td>'+money.format(Math.max(0,balance-vendorScheduled(v)))+'</td><td><button data-pay-vendor="'+esc(v.id)+'">Record payment</button></td></tr>'}).join("")+'</tbody></table></div>':empty("Add a supplier to track deposits and balances."))+
    '</section>'+
    '<section class="planner-card"><div class="planner-card-head"><h3>Upcoming &amp; overdue payments</h3><span>'+overdue.length+' overdue · '+money.format(overdue.reduce((sum,x)=>sum+x.amount,0))+'</span></div><div class="planner-mini-list">'+
      (upcoming.length?upcoming.slice(0,10).map(x=>'<div class="planner-budget-lines"><span>'+esc(x.name)+' · '+esc(x.source)+' · '+(x.dueDate<today?"OVERDUE · ":"")+dateLabel(x.dueDate)+'</span><strong>'+money.format(x.amount)+'</strong></div>').join(""):empty("No outstanding payments with a due date."))+'</div></section>'+
    '<section class="planner-list-card planner-list-card-full planner-payments-list"><div class="planner-list-tools"><input type="search" id="planner-search" placeholder="Search payments" value="'+esc(search)+'" /><span>'+filtered.length+' transactions</span></div>'+
      (filtered.length?'<div class="planner-table-wrap"><table class="planner-table"><thead><tr><th>Payment</th><th>Supplier</th><th>Amount</th><th>Due</th><th>Status</th></tr></thead><tbody>'+
      filtered.map(x=>{const v=db.vendors.find(v=>v.id===x.vendorId);return '<tr data-payment="'+esc(x.id)+'"><td>'+esc(x.description)+'</td><td>'+esc(v?.name||"—")+'</td><td>'+money.format(x.amount)+'</td><td>'+dateLabel(x.dueDate)+'</td><td>'+statusBadge(x.status)+'</td></tr>'}).join("")+'</tbody></table></div>':empty("Use + Record payment when you are ready to add a deposit or balance."))+
    '</section>'+
    '<dialog class="planner-record-modal" id="garden-savings-modal" aria-labelledby="garden-savings-modal-title">'+
      '<section class="planner-editor-card planner-modal-card">'+
        '<div class="planner-editor-head planner-modal-head"><div><span class="eyebrow">FUTURE GARDEN WEDDING</span><h3 id="garden-savings-modal-title">Savings goal</h3></div><button type="button" class="planner-modal-close" id="garden-savings-close" aria-label="Close">×</button></div>'+
        '<form id="garden-savings-form" class="planner-form-grid">'+
          formField("gardenSavingsTarget","Savings goal (PHP)","number",gardenGoal,false)+
          formField("gardenSavingsSaved","Saved so far (PHP)","number",gardenSaved,false)+
          formField("gardenSavingsNotes","Notes","textarea",db.settings.gardenSavingsNotes||"",false)+
          '<div class="planner-form-actions planner-field-wide"><button class="button primary" type="submit">Save garden fund</button><button class="button subtle" id="garden-savings-cancel" type="button">Cancel</button></div>'+
        '</form>'+
      '</section>'+
    '</dialog>'+
    '<dialog class="planner-record-modal" id="planner-payment-modal" aria-labelledby="planner-payment-modal-title">'+
      '<section class="planner-editor-card planner-modal-card">'+
        '<div class="planner-editor-head planner-modal-head"><div><span class="eyebrow">'+(selected?'EDIT PAYMENT':'NEW PAYMENT')+'</span><h3 id="planner-payment-modal-title">'+(selected?esc(selected.description):"Record payment")+'</h3></div>'+
          '<div class="planner-modal-head-actions">'+
            (selected?'<button type="button" class="planner-link-danger" id="planner-archive">Archive</button>':'')+
            '<button type="button" class="planner-modal-close" id="planner-modal-close" aria-label="Close">×</button>'+
          '</div>'+
        '</div>'+
        '<form id="planner-payment-form" class="planner-form-grid">'+
          formField("vendorId","Supplier","select",payment.vendorId,true,["",...vendorOptions.map(v=>v.id),...(payment.vendorId&&!vendorOptions.some(v=>v.id===payment.vendorId)?[payment.vendorId]:[])])+
          formField("description","Description","text",payment.description,true)+formField("amount","Amount (PHP)","number",payment.amount,true)+
          formField("dueDate","Due date","date",payment.dueDate,false)+formField("status","Status","select",payment.status,true,["Planned","Due","Paid","Cancelled"])+
          formField("paidDate","Paid date","date",payment.paidDate,false)+formField("method","Method","select",payment.method,false,["","Cash","Bank transfer","GCash","Maya","Card","Other"])+
          formField("receiptLink","Receipt reference URL","url",payment.receiptLink||"",false)+formField("notes","Notes","textarea",payment.notes,false)+
          '<div class="planner-form-actions planner-field-wide"><button class="button primary" type="submit">'+(selected?"Save payment":"Add payment")+'</button><button class="button subtle" id="planner-cancel" type="button">Cancel</button></div>'+
        '</form>'+
      '</section>'+
    '</dialog>';

  root.querySelector("#civil-funding-form")?.addEventListener("submit",e=>{e.preventDefault();if(!e.currentTarget.reportValidity())return;const fd=new FormData(e.currentTarget);for(const key of ["civilCashAvailable","civilMonthlyAngela","civilMonthlyJoseph"])db.settings[key]=Math.max(0,num(fd.get(key)));save();renderBudget()});
  const savingsModal=root.querySelector("#garden-savings-modal");
  const closeSavings=()=>{
    savingsModalOpen=false;
    if(savingsModal?.open)savingsModal.close();
    renderBudget();
  };
  root.querySelector("#garden-savings-edit")?.addEventListener("click",()=>{
    savingsModalOpen=true;
    recordModalOpen=false;
    selectedId=null;
    renderBudget();
  });
  if(savingsModal && savingsModalOpen){
    savingsModal.showModal();
    savingsModal.addEventListener("cancel",e=>{e.preventDefault();closeSavings()});
    savingsModal.addEventListener("click",e=>{if(e.target===savingsModal)closeSavings()});
    root.querySelector("#garden-savings-close")?.addEventListener("click",closeSavings);
    root.querySelector("#garden-savings-cancel")?.addEventListener("click",closeSavings);
  }
  root.querySelector("#garden-savings-form")?.addEventListener("submit",e=>{
    e.preventDefault();
    const fd=new FormData(e.currentTarget);
    db.settings.gardenSavingsTarget=Math.max(0,num(fd.get("gardenSavingsTarget")));
    db.settings.gardenSavingsSaved=Math.max(0,num(fd.get("gardenSavingsSaved")));
    db.settings.gardenSavingsNotes=String(fd.get("gardenSavingsNotes")||"").trim();
    savingsModalOpen=false;
    save();
    renderBudget();
    updateToolbar();
  });

  const modal=root.querySelector("#planner-payment-modal");
  const closeModal=()=>{
    recordModalOpen=false;
    selectedId=null;
    if(modal?.open)modal.close();
    renderBudget();
  };

  const select=root.querySelector("#f-vendorId");
  if(select){[...select.options].forEach(opt=>{const v=db.vendors.find(v=>v.id===opt.value);if(v)opt.textContent=v.name+(v.archived?" (archived)":v.status==="Cancelled"?" (cancelled)":"")})}

  root.querySelectorAll("[data-pay-vendor]").forEach(button=>button.addEventListener("click",()=>{
    selectedId=null;paymentVendorPrefill=button.dataset.payVendor;recordModalOpen=true;renderBudget();
  }));
  root.querySelector("#planner-new-payment")?.addEventListener("click",()=>{
    paymentVendorPrefill="";
    selectedId=null;
    recordModalOpen=true;
    renderBudget();
  });
  root.querySelectorAll("[data-budget-id]").forEach(input=>input.addEventListener("change",()=>{
    const cat=db.budgetCategories.find(c=>c.id===input.dataset.budgetId);
    if(cat)cat.allocated=Math.max(0,num(input.value));
    save();
    renderBudget();
  }));
  root.querySelector("#planner-search").addEventListener("input",e=>{
    search=e.target.value;
    renderBudget();
    const box=root.querySelector("#planner-search");
    if(box){box.focus();box.setSelectionRange(box.value.length,box.value.length)}
  });
  root.querySelectorAll("[data-payment]").forEach(row=>row.addEventListener("click",()=>{
    selectedId=row.dataset.payment;
    recordModalOpen=true;
    renderBudget();
  }));

  if(modal && recordModalOpen){
    modal.showModal();
    modal.addEventListener("cancel",e=>{e.preventDefault();closeModal()});
    modal.addEventListener("click",e=>{if(e.target===modal)closeModal()});
    root.querySelector("#planner-modal-close")?.addEventListener("click",closeModal);
    root.querySelector("#planner-cancel")?.addEventListener("click",closeModal);
  }

  root.querySelector("#planner-payment-form")?.addEventListener("submit",e=>{
    e.preventDefault();
    if(!e.currentTarget.reportValidity())return;
    const fd=new FormData(e.currentTarget);
    if(num(fd.get("amount"))<=0){alert("Enter a payment amount greater than zero.");return;}
    const rec=selected||{id:uid("pay"),archived:false};
    if(!db.vendors.some(v=>v.id===String(fd.get("vendorId")))){alert("Select a valid supplier.");return;}
    rec.vendorId=String(fd.get("vendorId"));
    rec.description=String(fd.get("description")).trim();
    rec.amount=Math.max(0,num(fd.get("amount")));
    rec.dueDate=String(fd.get("dueDate")||"");
    rec.status=String(fd.get("status"));
    rec.paidDate=rec.status==="Paid"?String(fd.get("paidDate")||todayISO()):"";
    rec.method=String(fd.get("method")||"");
    rec.notes=String(fd.get("notes")||"").trim();
    rec.receiptLink=String(fd.get("receiptLink")||"").trim();
    if(!selected)db.payments.push(rec);
    paymentVendorPrefill="";
    recordModalOpen=false;
    selectedId=null;
    save();
    renderBudget();
    updateToolbar();
  });
  const archive=root.querySelector("#planner-archive");
  if(archive)archive.addEventListener("click",()=>{
    if(!confirm(selected.status==="Paid"?"Archive this paid transaction? This removes the payment from spending totals. Use only to correct a mistaken or duplicate record.":"Archive this payment record?"))return;
    selected.archived=true;
    recordModalOpen=false;
    selectedId=null;
    save();
    renderBudget();
    updateToolbar();
  });
  bindFinanceTabs();
  bindJumps();
}
// Firebase callable failures are often generic in a mobile browser.
function invitationServiceError(error, service = "invitation service") {
  const code=String(error?.code || "unknown").replace(/^functions\//,"").toLowerCase();
  const message=String(error?.message || "").trim();
  const hint=message && !/^(internal|0|unknown)$/i.test(message)
    ? " "+message : "";
  if(code==="internal" || code==="not-found" || code==="unavailable" ||
     code==="unknown" || message==="0") {
    return "The Firebase "+service+" is unavailable or failed on the server ("+
      code+"). Check Firebase Console > Functions in asia-southeast1 for the "+
      "deployed function and inspect its logs. GitHub Pages does not deploy Firebase Functions."+hint;
  }
  if(code==="unauthenticated" || code==="permission-denied")
    return "Firebase did not authorize the "+service+" request ("+code+
      "). Sign in as a verified wedding owner. If this persists after the latest Functions deployment, check the Cloud Run/Functions invocation permissions."+hint;
  if(code==="failed-precondition")
    return "The "+service+" needs additional Firebase or Google Drive setup ("+
      code+")."+hint;
  if(code==="already-exists")
    return "This guest already has an invitation. Use Regenerate link instead.";
  return "The "+service+" failed ("+code+")."+(hint||" Please inspect Firebase Functions logs.");
}

let issuedInvitationLink="";
let issuedInvitationMessage="";
function guestInvitationUrl(code) {
  return new URL("./guest-details.html#"+String(code),window.location.href).href;
}
function invitationManagerCard() {
  if(organizerRole!=="owner")return "";
  const guests=active(db.guests);
  return '<section class="planner-invitation-card" aria-labelledby="invitation-manager-title">'+
    '<span class="eyebrow">GUEST INVITATIONS · OWNER ACCESS</span>'+
    '<h3 id="invitation-manager-title">Invitation links &amp; camera access</h3>'+
    '<p>Create a guest under <strong>Guests &amp; RSVPs</strong>, then select them here to issue a real invitation link. '+
    'The camera can be opened or closed separately for each invitation, without a time limit. '+
    'Issued links and Messenger messages can be reopened and copied again from the invitation list.</p>'+
    '<label for="invitation-guest-select">Saved guest or family</label>'+
    '<select id="invitation-guest-select" class="planner-invite-select">'+
      '<option value="">Choose a saved guest</option>'+
      guests.map(g=>'<option value="'+esc(g.id)+'">'+esc(g.name)+" · "+esc(g.seats)+" seats</option>").join("")+
    '</select>'+
    '<div class="planner-invitation-actions">'+
      '<button class="button primary" type="button" id="invitation-create"'+(!guests.length?" disabled":"")+'>Generate invitation link</button>'+
      '<button class="button outlined" type="button" id="invitation-refresh">Refresh invitations</button>'+
    '</div>'+
    '<p id="invitation-manager-status" class="planner-invitation-status" role="status" aria-live="polite">'+
      'Only verified owners can issue links or remove guests. Guest verification uses Firebase.</p>'+
    '<div id="invitation-generated-link" class="planner-invitation-link" hidden>'+
      '<label for="invitation-link-value">Private invitation link</label>'+
      '<input type="text" id="invitation-link-value" readonly autocomplete="off" />'+
      '<label for="invitation-message-value">Messenger message</label>'+
      '<textarea id="invitation-message-value" rows="10" readonly></textarea>'+
      '<div class="planner-invitation-actions">'+
        '<button type="button" class="button outlined" id="invitation-copy-message">Copy Messenger message</button>'+
        '<button type="button" class="button outlined" id="invitation-copy">Copy link only</button>'+
        '<a class="button primary" id="invitation-open" target="_blank" rel="noopener noreferrer">Open guest invitation</a>'+
      '</div>'+
    '</div>'+
    '<div class="planner-invitation-list" id="invitation-list" aria-live="polite">Loading issued invitations…</div>'+
  '</section>';
}
function bindInvitationManager() {
  const manager=root.querySelector(".planner-invitation-card");
  const panel=manager?.querySelector("#invitation-list");
  const status=manager?.querySelector("#invitation-manager-status");
  if(!panel||!status)return;
  let busy=false;
  const run=async(name,data)=> (await callWeddingFunction(name)(data)).data||{};
  const setBusy=value=>{
    busy=value;
    for(const button of manager.querySelectorAll("#invitation-create,#invitation-refresh,[data-invitation-action]"))
      button.disabled=value;
  };
  const invitationMessage=(guest,link,code)=>{
    const cleanCode=String(code||"").trim().toUpperCase();
    const formattedCode=/^[A-HJ-NP-Z2-9]{8}$/.test(cleanCode)?cleanCode.slice(0,4)+"-"+cleanCode.slice(4):cleanCode;
    const date=db.settings.date?dateLabel(db.settings.date):"Date to be confirmed";
    const ceremony=String(db.settings.ceremony||"Civil wedding").trim()||"Civil wedding";
    const venue=String(db.settings.venue||"Venue to be confirmed").trim()||"Venue to be confirmed";
    const city=String(db.settings.city||"Location to be confirmed").trim()||"Location to be confirmed";
    const seats=Math.max(1,Number(guest?.seats)||1);
    const mode=String(db.settings.rsvpMode||"Both");
    const confirmation=mode==="Website only"
      ? "Please open the link and confirm your attendance on the invitation page."
      : mode==="Messenger only"
        ? "Please reply to this Messenger conversation to confirm if you can attend and how many of the reserved seats you will use."
        : "You can confirm on the invitation page, or simply reply here in Messenger with whether you can attend and how many reserved seats you will use.";
    return [
      "Hi "+(guest?.name||"there")+"!",
      "",
      "Angela & Joseph would love to invite you to our "+ceremony.toLowerCase()+".",
      "",
      "Date: "+date,
      "Ceremony: "+ceremony,
      "Venue: "+venue,
      "Location: "+city,
      "Seats reserved: "+seats,
      ...(db.settings.rsvpDeadline?["RSVP by: "+dateLabel(db.settings.rsvpDeadline)+" (Philippine time)"]:[]),
      "",
      "YOUR INVITATION CODE",
      formattedCode,
      "Please save this code. You can use it to reopen your invitation or access the wedding camera if needed.",
      "",
      "YOUR PRIVATE INVITATION LINK",
      "Open this link for the full wedding guide — attire, what to bring, preparation, venue instructions, reminders — and your wedding-camera pass:",
      link,
      "Please keep your invitation code and link private.",
      "",
      confirmation,
      "",
      "Thank you — we hope to celebrate with you. 🤍"
    ].join("\n");
  };
  const copyText=async(value,fallbackSelector="")=>{
    if(!value)return false;
    try{
      await navigator.clipboard.writeText(value);
      return true;
    }catch{
      const fallback=fallbackSelector?manager.querySelector(fallbackSelector):null;
      if(fallback?.select)fallback.select();
      return false;
    }
  };
  const displayLink=(code,guest)=>{
    issuedInvitationLink=guestInvitationUrl(code);
    issuedInvitationMessage=invitationMessage(guest,issuedInvitationLink,code);
    const output=manager.querySelector("#invitation-link-value");
    if(output)output.value=issuedInvitationLink;
    const message=manager.querySelector("#invitation-message-value");
    if(message)message.value=issuedInvitationMessage;
    const anchor=manager.querySelector("#invitation-open");
    if(anchor)anchor.href=issuedInvitationLink;
    const area=manager.querySelector("#invitation-generated-link");
    if(area)area.hidden=false;
  };
  const refresh=async()=>{
    // Read current planner attendance and issued links together. Keep the
    // existing guest data until both reads finish, and never apply a stale
    // response after navigating away or signing out.
    const [freshGuests,result]=await Promise.all([
      remoteActive?plannerFirestore.refreshGuests():Promise.resolve(db.guests),
      run("listInvitations",{})
    ]);
    if(!panel.isConnected||!remoteActive||organizerRole!=="owner")return;
    db.guests=freshGuests;
    const guestPicker=manager.querySelector("#invitation-guest-select");
    if(guestPicker){
      const selected=guestPicker.value;
      guestPicker.innerHTML='<option value="">Choose a saved guest</option>'+active(db.guests).map(g=>'<option value="'+esc(g.id)+'">'+esc(g.name)+" · "+esc(g.seats)+" seats</option>").join("");
      guestPicker.value=selected;
      if(!guestPicker.value)guestPicker.value="";
    }
    const invitations=result.items||[];
    if(!invitations.length){panel.innerHTML='<p class="planner-muted">No invitations issued yet.</p>';return;}
    panel.innerHTML='<div class="planner-table-wrap"><table class="planner-table">'+
      '<thead><tr><th>Guest / family</th><th>Seats</th><th>Attendance</th><th>Sent (manual)</th><th>Film</th><th>Camera</th><th>Actions</th></tr></thead><tbody>'+
      invitations.map(item=>{const linked=db.guests.find(g=>g.id===item.sourceGuestId);const attendance=linked?.rsvp||item.rsvp||"Pending";const seats=Number(linked?.seats||item.invitedSeats);const confirmed=Math.min(seats,Number(linked?.confirmed??item.confirmedSeats??0));return '<tr><td>'+esc(linked?.name||item.partyLabel)+
        (item.status==="deleting"?' · DELETION PENDING':'')+
        '</td><td>'+esc(seats)+'</td><td>'+esc(attendance)+
        ((attendance==="Yes")?" · "+esc(confirmed)+"/"+esc(seats):"")+
        '</td><td>'+dateLabel(linked?.invitationSentDate)+
        '</td><td>'+esc(item.photosUsed)+' / '+esc(item.photoLimit)+
        '</td><td>'+esc(item.cameraAccessEnabled?"Open":"Closed")+
        '</td><td><div class="planner-invite-actions">'+
        (item.status==="active"
          ? (item.code
              ? '<button type="button" data-invitation-action="copy-link" data-invitation-id="'+esc(item.id)+'">Copy link</button>'+
                '<button type="button" data-invitation-action="copy-message" data-invitation-id="'+esc(item.id)+'">Copy Messenger message</button>'+
                '<button type="button" data-invitation-action="open" data-invitation-id="'+esc(item.id)+'">Open invitation</button>'
              : '')+
            (linked&&!linked.archived&&!linked.invitationSentDate?'<button type="button" data-invitation-action="mark-sent" data-invitation-id="'+esc(item.id)+'">Mark sent</button>':"")+
            '<button type="button" data-invitation-action="camera" data-invitation-id="'+esc(item.id)+'">'+
              (item.cameraAccessEnabled?"Close camera":"Open camera")+'</button>'+
            '<button type="button" data-invitation-action="rotate" data-invitation-id="'+esc(item.id)+'">Regenerate link</button>'
          : "")+
        '<button type="button" class="planner-link-danger" data-invitation-action="delete" data-invitation-id="'+esc(item.id)+'">Delete guest &amp; photos</button>'+
        '</div></td></tr>'}).join("")+
      '</tbody></table></div>';
    panel.querySelectorAll("[data-invitation-action]").forEach(button=>{
      button.addEventListener("click",async()=>{
        if(busy)return;
        const item=invitations.find(x=>x.id===button.dataset.invitationId);
        if(!item)return;
        const action=button.dataset.invitationAction;
        if(action==="mark-sent"){
          const guest=db.guests.find(g=>g.id===item.sourceGuestId&&!g.archived);if(!guest)return;
          if(!confirm("Mark this invitation as already sent? This does not send a message."))return;
          guest.invitationSentDate=todayISO();guest.invitationChannel=guest.invitationChannel||"";
          setBusy(true);try{if(await save()){await refresh();status.textContent="Invitation marked sent. No message was transmitted.";}}catch(error){status.textContent="Saved status could not be refreshed: "+(error?.message||"")}finally{setBusy(false)}return;
        }
        const actionLabel=action==="camera"?(item.cameraAccessEnabled?"close":"open"):
          action==="rotate"?"regenerate":action==="copy-link"?"copy link":
          action==="copy-message"?"copy message":action==="open"?"open":"delete";
        if(action==="copy-link" || action==="copy-message" || action==="open"){
          if(!item.code){
            status.textContent="This older invitation cannot be copied from the owner list. Use Regenerate link once, then future copies will remain available.";
            return;
          }
          const guest=db.guests.find(g=>g.id===item.sourceGuestId)||{name:item.partyLabel,seats:item.invitedSeats};
          const link=guestInvitationUrl(item.code);
          if(action==="open"){
            window.open(link,"_blank","noopener,noreferrer");
            status.textContent="Opened "+item.partyLabel+"'s current invitation.";
            return;
          }
          const value=action==="copy-link"?link:invitationMessage(guest,link,item.code);
          displayLink(item.code,guest);
          const copied=await copyText(value,action==="copy-link"?"#invitation-link-value":"#invitation-message-value");
          status.textContent=copied
            ? (action==="copy-link"?"Invitation link copied for ":"Messenger message copied for ")+item.partyLabel+"."
            : "Your browser blocked automatic copying. Open the invitation panel and copy it manually.";
          return;
        }
        if(action==="delete"){
          const verified=prompt("Permanently delete this invitation, its camera access, BOTH Drive photo copies, the Sheet log rows and its linked planning guest? Type DELETE to confirm: "+
            item.partyLabel);
          if(verified!=="DELETE")return;
        }else if(action==="rotate" && !confirm("Replace the previous invitation link for "+item.partyLabel+"? The old link will stop working."))return;
        setBusy(true);
        status.textContent="Processing "+actionLabel+" for "+item.partyLabel+"…";
        try{
          if(action==="camera"){
            await run("setInvitationCameraAccess",{
              invitationId:item.id,enabled:!item.cameraAccessEnabled
            });
            status.textContent="Camera "+(item.cameraAccessEnabled?"closed":"opened")+
              " for "+item.partyLabel+".";
          }else if(action==="rotate"){
            const result=await run("rotateInvitation",{invitationId:item.id});
            displayLink(result.code,db.guests.find(g=>g.id===item.sourceGuestId)||{name:item.partyLabel,seats:item.invitedSeats});
            status.textContent="New invitation link issued and saved for future resends. The old code is invalid.";
          }else{
            await run("deleteInvitationAndPhotos",{invitationId:item.id});
            if(item.sourceGuestId){
              const exists=db.guests.some(g=>g.id===item.sourceGuestId);
              if(exists){
                db.guests=db.guests.filter(g=>g.id!==item.sourceGuestId);
                save();
              }
            }
            issuedInvitationLink="";
            const area=manager.querySelector("#invitation-generated-link");
            if(area)area.hidden=true;
            status.textContent="Invitation, associated Drive photos, Sheet audit rows and linked planning guest permanently removed.";
          }
          await refresh();
        }catch(error){
          status.textContent="Could not complete "+actionLabel+": "+
            invitationServiceError(error,"invitation service")+
            (action==="delete" ? " If deletion failed, access remains revoked and you can retry." : "");
        }finally{setBusy(false);}
      });
    });
  };
  manager.querySelector("#invitation-create")?.addEventListener("click",async()=>{
    if(busy)return;
    const selected=manager.querySelector("#invitation-guest-select")?.value;
    const guest=active(db.guests).find(g=>g.id===selected);
    if(!guest){status.textContent="Select a saved guest first.";return;}
    setBusy(true);status.textContent="Issuing a private link for "+guest.name+"…";
    try{
      // Ensure the new saved guest exists in Firebase before linking their
      // code, avoiding a race with a just-submitted Guests & RSVPs form.
      if(remoteActive)await plannerFirestore.queue(db);
      const issued=await run("createInvitation",{
        partyLabel:guest.name,side:guest.side||"Shared",
        invitedSeats:Math.min(30,Math.max(1,Number(guest.seats)||1)),
        notes:"",rsvp:"Pending",sourceGuestId:guest.id
      });
      displayLink(issued.code,guest);
      try {
        await run("setInvitationCameraAccess",{
          invitationId:issued.invitationId,enabled:true
        });
        status.textContent="Invitation link ready and saved for future resends. Camera enabled for this guest until you close or delete it.";
      }catch(error){
        status.textContent="Invitation created, but camera access could not be enabled: "+
          invitationServiceError(error,"camera access")+
          " Copy the link, then use Open camera in the invitation list.";
      }
      await refresh();
    }catch(error){status.textContent="Invitation creation failed: "+
      invitationServiceError(error,"invitation creation");}
    finally{setBusy(false);}
  });
  manager.querySelector("#invitation-refresh")?.addEventListener("click",()=>{
    refresh().catch(error=>{status.textContent="Could not load invitations: "+
      invitationServiceError(error,"invitation list");});
  });
  manager.querySelector("#invitation-copy-message")?.addEventListener("click",async()=>{
    if(!issuedInvitationMessage)return;
    const copied=await copyText(issuedInvitationMessage,"#invitation-message-value");
    status.textContent=copied
      ?"Messenger message copied. Paste it into your PM conversation with the guest."
      :"Copy the selected Messenger message using your browser.";
  });
  manager.querySelector("#invitation-copy")?.addEventListener("click",async()=>{
    if(!issuedInvitationLink)return;
    const copied=await copyText(issuedInvitationLink,"#invitation-link-value");
    status.textContent=copied
      ?"Invitation link copied. It can be opened on another phone."
      :"Copy the selected link using your browser.";
  });
  refresh().catch(error=>{
    panel.textContent="Invitation list unavailable. Open Firebase Console > Functions to verify deployment.";
    status.textContent=invitationServiceError(error,"invitation list");
  });
}

function renderPhotoArchive(){
  root.innerHTML=header("Invitation links & photos","Manage private invitation links and view confirmed wedding camera uploads.")+
    invitationManagerCard()+
    '<section id="photo-archive-panel" aria-label="Photo archive"><div class="planner-card"><div class="planner-loading-state">Loading private photo archive…</div></div></section>';
  bindInvitationManager();
  loadPhotoArchive(root.querySelector("#photo-archive-panel"));
}
async function loadPhotoArchive(panel){
  if(!panel)return;
  const request=++archiveLoadSequence;
  const current=()=>request===archiveLoadSequence&&panel.isConnected&&currentView==="photos"&&remoteActive&&organizerRole==="owner";
  const refresh=panel.querySelector("#photo-refresh");
  if(refresh){refresh.disabled=true;refresh.textContent="Refreshing…";}
  try {
    const statusFn = callWeddingFunction("driveStorageStatus");
    const listFn = callWeddingFunction("listPhotoUploads");
    // The private Drive status and Firestore photo index are independent.
    // A Drive OAuth issue must not hide otherwise accessible photo records.
    const [statusResult, listResult] = await Promise.allSettled([
      statusFn({}),
      listFn({ limit: 300 }),
    ]);
    if(!current())return;
    const storageReady=statusResult.status==="fulfilled";
    const archiveReady=listResult.status==="fulfilled";
    const storage = storageReady ? (statusResult.value.data || {}) : {};
    const items = archiveReady ? (listResult.value.data?.items || []) : [];
    const issues=[];
    if(!storageReady)issues.push(
      "Drive storage: "+invitationServiceError(statusResult.reason,"Google Drive connection"));
    if(!archiveReady)issues.push(
      "Photo records: "+invitationServiceError(listResult.reason,"photo archive"));
    const onlyDriveSetupIssue=!storageReady && archiveReady;
    const issuesHtml=issues.length
      ? '<section class="planner-card '+(onlyDriveSetupIssue?"planner-warning-card":"planner-error-card")+'"><h3>'+
          (onlyDriveSetupIssue?"Photo storage setup needed":"Backend services need attention")+'</h3>'+
          issues.map(message=>'<p>'+esc(message)+'</p>').join("")+
          '<p>'+(onlyDriveSetupIssue
            ?"Invitations, guest records and attendance can still work while Google Drive photo storage is being configured."
            :"Check Cloud Functions in project mywedding-1ad09 (asia-southeast1). This does not mean your existing photos or guest records were deleted.")+'</p>'+
        '</section>'
      : '';
    const rawBytes = items.reduce((sum,item)=>sum+num(item.rawBytes),0);
    const wmBytes = items.reduce((sum,item)=>sum+num(item.watermarkedBytes),0);
    const uniquePasses = new Set(items.map(item=>item.invitationId).filter(Boolean)).size;
    const realFrames=items.length;
    const mb = value => (value/1024/1024).toFixed(1)+" MB";

    panel.innerHTML = '<div class="planner-page-head"><div><h2>Photo archive</h2><p>Confirmed guest photos and private storage.</p></div><button class="button outlined planner-compact" id="photo-refresh">Refresh photos</button></div>'+issuesHtml+
    (archiveReady ? '<div class="planner-metrics compact">'+
      metric("Real frames",realFrames,"Finalized guest uploads")+
      metric("Invitation passes",uniquePasses,"Unique guest/family codes")+
      metric("RAW storage",mb(rawBytes),"Clean archival originals")+
      metric("Wedding copies",mb(wmBytes),"Filtered + watermarked")+
    '</div>' : '')+
    (storageReady ? '<div class="planner-budget-layout">'+
      '<section class="planner-card"><div class="planner-card-head"><h3>Private storage</h3><span>'+(storage.connected?"Connected":"Needs setup")+'</span></div>'+
      '<div class="planner-definition">'+
        '<div><dt>Parent folder</dt><dd>'+esc(storage.parent?.name||"Guest Photos")+'</dd></div>'+
        '<div><dt>RAW folder</dt><dd>'+esc(storage.raw?.name||"RAW")+'</dd></div>'+
        '<div><dt>Wedding copies</dt><dd>'+esc(storage.watermarked?.name||"WATERMARKED")+'</dd></div>'+
        '<div><dt>Audit sheet</dt><dd>'+esc(storage.sheet?.properties?.title||"Photo Index")+'</dd></div>'+
      '</div></section>'+
      '<section class="planner-card"><div class="planner-card-head"><h3>Archive policy</h3><span>Website managed</span></div>'+
      '<p class="planner-muted">The Google Sheet is protected against accidental manual edits during the wedding. After the wedding, its protection can be removed and it can become a normal editable archive.</p>'+
      '</section>'+
    '</div>' : '')+
    (archiveReady ? '<section class="planner-list-card"><div class="planner-list-tools"><strong>Latest frames</strong><span>'+items.length+' loaded</span></div>'+
      (items.length?'<div class="planner-table-wrap"><table class="planner-table"><thead><tr><th>Frame</th><th>Guest / party</th><th>Captured</th><th>Format</th><th>Effect</th><th>Archive</th></tr></thead><tbody>'+
        items.map(item=>'<tr><td>#'+String(item.frameNumber||0).padStart(2,"0")+'</td><td>'+esc(item.partyLabel||"Invitation")+'</td><td>'+esc(item.capturedAt?new Date(item.capturedAt).toLocaleString("en-PH",{dateStyle:"medium",timeStyle:"short"}):"—")+'</td><td>'+esc((item.orientation||"")+" · "+(item.camera||""))+'</td><td>'+esc(item.effect||"Natural")+'</td><td>'+statusBadge(item.sheetLogged?"Logged":"Sheet pending")+'</td></tr>').join("")+
      '</tbody></table></div>':empty("No guest-camera frames have been finalized yet."))+
    '</section>' : '');

    panel.querySelector("#photo-refresh")?.addEventListener("click",()=>loadPhotoArchive(panel));
  } catch(error) {
    console.error("Photo archive load failed",error);
    if(!current())return;
    panel.innerHTML = '<div class="planner-page-head"><h2>Photo archive</h2><button class="button outlined" id="photo-refresh">Retry</button></div>'+
      '<div class="planner-card planner-error-card"><h3>Archive connection needs attention</h3><p>'+
        esc(invitationServiceError(error,"photo archive"))+'</p></div>';
    panel.querySelector("#photo-refresh")?.addEventListener("click",()=>loadPhotoArchive(panel));
  }
}

// Reports are generated from the signed-in organizer's loaded data only.
function csvCell(value) {
  let s=String(value??"");
  // Prevent spreadsheet formula injection, including leading whitespace.
  if(typeof value!=="number"&&/^[\s\uFEFF]*[=+\-@\t\r\n]/.test(s))s="'"+s;
  return '"'+s.replace(/"/g,'""')+'"';
}
function csvDocument(rows) {return "\uFEFF"+rows.map(row=>row.map(csvCell).join(",")).join("\r\n")+"\r\n";}
function reportRows(data,kind,seatLabel=null){
  const table=g=>seatLabel?seatLabel(g):g.table;
  const guests=active(data.guests),vendors=active(data.vendors),expenses=active(data.expenses);
  if(kind==="guests")return [["Guest / party","Side","Reserved","RSVP","Confirmed","Table","Sent date","Follow-up","Checked in"],...guests.map(g=>[g.name,g.side,num(g.seats),g.rsvp,num(g.confirmed),table(g),g.invitationSentDate,g.followUpDate,num(g.checkedIn)])];
  if(kind==="catering")return [["Party","Table","Confirmed seats","Dietary notes (party-level)"],...guests.filter(g=>g.rsvp==="Yes"&&num(g.confirmed)>0).map(g=>[g.name,table(g),Math.min(num(g.seats),num(g.confirmed)),g.dietary])];
  if(kind==="suppliers")return [["Supplier","Category","Status","Quotation PHP","Agreed PHP","Budget treatment","Package","Contract status","Quotation expires","Reserve by","Arrival time","Arrival status"],...vendors.map(v=>[v.name,v.category,v.status,num(v.quote),num(v.agreed),v.forecastTreatment||"Include",v.package,v.contractStatus,v.quoteValidUntil,v.reserveBy,v.arrivalTime,v.arrivalStatus])];
  if(kind==="contributions")return [["Date","Fund","Contributor","Description","Type","Amount PHP","Receipt reference"],...active(data.contributions).map(r=>[r.transactionDate,r.fund,r.contributor,r.name,r.direction,num(r.amount),r.receiptLink])];
  if(kind==="expenses")return [["Expense","Category","Status","Expected PHP","Actual PHP","Paid PHP","Due date","Receipt reference","Archived"],...(data.expenses||[]).map(x=>[x.name,x.category,x.status,num(x.expectedCost),num(x.actualCost),num(x.paid),x.dueDate,x.receiptLink,x.archived?"Yes":"No"])];
  if(kind==="payments")return [["Supplier","Description","Amount PHP","Status","Due date","Paid date","Method","Receipt reference","Archived"],...(data.payments||[]).map(p=>[(data.vendors||[]).find(v=>v.id===p.vendorId)?.name||"Unknown supplier",p.description,num(p.amount),p.status,p.dueDate,p.paidDate,p.method,p.receiptLink,p.archived?"Yes":"No"])];
  if(kind==="timeline")return [["Time","Activity","Location","Lead","Status","Notes"],...active(data.timeline).slice().sort((a,b)=>String(a.time).localeCompare(String(b.time))).map(t=>[t.time,t.title,t.location,t.owner,t.status,t.notes])];
  return [];
}
function allowedReports(role){
  return role==="finance"?["suppliers","contributions","expenses","payments","budget-summary"]:role==="coordinator"?["guests","catering","suppliers","timeline"]:["guests","catering","suppliers","contributions","expenses","payments","budget-summary","timeline"];
}
function renderReports(){
  const labels={"guests":"Guest list & attendance","catering":"Catering & dietary summary","suppliers":"Supplier comparison","contributions":"Actual contributions","expenses":"Direct expense ledger","payments":"Supplier payments","budget-summary":"Budget by category","timeline":"Wedding-day run of show"};
  root.innerHTML=header("Reports & exports","Download a CSV snapshot of the latest data loaded in this organizer session.")+
    (organizerRole!=="finance"?seatingNotice():"")+(approvedVenueState.status==="approved"&&organizerRole!=="finance"?'<p class="planner-muted">Guest and catering reports use approved seating revision '+approvedVenueState.snapshot.revision+'.</p>':"")+
    '<section class="planner-card"><p>Files may contain private wedding information. Share only the relevant report with authorized recipients. No invitation codes or guest contact details are included in the guest or catering exports.</p><div class="planner-mini-list">'+allowedReports(organizerRole).map(k=>'<button data-report="'+esc(k)+'"><span>'+esc(labels[k])+'</span><strong>CSV download</strong></button>').join("")+'</div></section>';
  root.querySelectorAll("[data-report]").forEach(b=>b.addEventListener("click",()=>{
    const kind=b.dataset.report;if(!allowedReports(organizerRole).includes(kind))return;
    if(["guests","catering"].includes(kind)&&approvedVenueState.status!=="legacy"&&approvedVenueState.status!=="approved"){alert("Verify the seating source before exporting guest or catering reports.");return;}
    const projection=["guests","catering"].includes(kind)?approvedProjection():null;
    if(!confirm("Download "+labels[kind]+"? Keep the exported file private."))return;
    const rows=kind==="budget-summary"?[["Category","Allocated PHP","Projected PHP","Paid PHP","Headroom PHP"],...db.budgetCategories.map(c=>[c.name,num(c.allocated),categoryForecast(c.name),categoryPaid(c.name),num(c.allocated)-categoryForecast(c.name)]),["WEDDING TOTAL (budget vs all forecast)",num(db.settings.budget),totalCommitted(),totalPaid(),num(db.settings.budget)-totalCommitted()]]:reportRows(db,kind,projection?g=>approvedLocation(g,projection):null);
    const url=URL.createObjectURL(new Blob([csvDocument(rows)],{type:"text/csv;charset=utf-8"}));
    const a=document.createElement("a");a.href=url;a.download="wedding-"+kind+"-"+todayISO()+".csv";a.click();setTimeout(()=>URL.revokeObjectURL(url),500);
  }));
  if(organizerRole!=="finance"&&approvedVenueState.status==="approved"){
    const host=document.createElement("div");root.append(host);
    const snapshot=approvedVenueState.snapshot,actor=plannerFirestore.user?.uid;
    import("./venue-export-panel.js?v=3").then(module=>{
      if(!host.isConnected||currentView!=="reports"||plannerFirestore.user?.uid!==actor||organizerRole==="finance"||approvedVenueState.snapshot!==snapshot)return;
      module.mountVenueExports(host,{getSource:()=>approvedVenueState.snapshot===snapshot?snapshot:null,getGuests:()=>db.guests});
    }).catch(()=>{if(host.isConnected)host.textContent="Venue exports could not load. Reopen Reports to retry.";});
  }
  bindJumps();
}
function dayOperations(data){
  const timeline=active(data.timeline).slice().sort((a,b)=>String(a.time||"99:99").localeCompare(String(b.time||"99:99")));
  const suppliers=active(data.vendors).filter(v=>v.status==="Booked").sort((a,b)=>String(a.arrivalTime||"99:99").localeCompare(String(b.arrivalTime||"99:99")));
  const next=timeline.find(t=>t.status!=="Done");
  return {timeline,suppliers,next,done:timeline.filter(t=>t.status==="Done").length,arrived:suppliers.filter(v=>["On site","Completed"].includes(v.arrivalStatus)).length,delayed:suppliers.filter(v=>v.arrivalStatus==="Delayed").length};
}
function renderOperations(){
  const ops=dayOperations(db), projection=approvedProjection(), seats=projection||seatingSummary(db.guests,approvedVenueState.status==="legacy"?db.tables:[]);
  root.innerHTML=header("Wedding-day operations","Coordinator dashboard · manual status updates, Philippine time.","<button class='button outlined planner-compact' data-jump='timeline'>Edit timeline</button>")+
    '<div class="planner-metrics compact">'+metric("Timeline completed",ops.done+" / "+ops.timeline.length)+metric("Suppliers arrived",ops.arrived+" / "+ops.suppliers.length,ops.delayed+" delayed")+metric("Guest check-ins",seats.checkedIn+" / "+seats.confirmed)+metric("Next activity",ops.next?.time||"—",ops.next?.title||"No open activities")+'</div>'+
    '<section class="planner-card"><div class="planner-card-head"><h3>Run of show</h3><button data-jump="timeline">Manage timeline</button></div><div class="planner-mini-list">'+(ops.timeline.length?ops.timeline.map(t=>'<button data-open-view="timeline" data-open-id="'+esc(t.id)+'"><span>'+esc(t.time+" · "+t.title)+'</span><small>'+esc(t.location||"")+" · "+esc(t.owner||"Unassigned")+'</small>'+statusBadge(t.status)+'</button>').join(""):empty("Add timeline activities."))+'</div></section>'+
    '<section class="planner-card"><div class="planner-card-head"><h3>Booked supplier arrivals</h3><button data-jump="vendors">Manage suppliers</button></div><div class="planner-mini-list">'+(ops.suppliers.length?ops.suppliers.map(v=>'<button data-open-view="vendors" data-open-id="'+esc(v.id)+'"><span>'+esc((v.arrivalTime||"Time TBD")+" · "+v.name)+'</span><small>'+esc(v.dayContact||"No point of contact")+'</small>'+statusBadge(v.arrivalStatus||"Expected")+'</button>').join(""):empty("No booked suppliers yet."))+'</div></section>'+
    (projection?approvedSeatingCard(projection):approvedVenueState.status!=="legacy"?seatingNotice():'<section class="planner-card"><div class="planner-card-head"><h3>Reception</h3><button data-jump="guests">Manage check-ins</button></div><p>'+seats.unassigned+' confirmed seats unassigned · '+seats.dietary+' parties with dietary notes · '+seats.checkInMismatch+' check-in mismatches</p></section>')+
    (projection?'<section class="planner-card"><button data-jump="guests">Manage guest check-ins</button></section><div id="attendance-map-host"></div>':"");
  bindJumps();
  if(projection){
    const host=root.querySelector("#attendance-map-host"),actor=plannerFirestore.user?.uid,snapshot=approvedVenueState.snapshot;
    import("./venue-attendance.js?v=4").then(module=>{
      if(!host?.isConnected||currentView!=="operations"||plannerFirestore.user?.uid!==actor||!remoteActive||!canOpenPlannerView("operations"))return;
      module.mountAttendanceMap(host,{snapshot,guests:db.guests,
        refresh:async()=>{if(!host.isConnected||!remoteActive||unsavedChanges||venueDraftSession?.pending)throw Error("Finish saving current edits before refreshing.");const data=await plannerFirestore.readVenueAttendance(actor);if(!host.isConnected||plannerFirestore.user?.uid!==actor||currentView!=="operations")throw Error("Organizer session changed.");if(!data.snapshot)throw Error("No approved layout is available.");return data;},
        openGuest:async id=>{
          const revision=saveRevision;
          const ready=()=>host.isConnected&&remoteActive&&plannerFirestore.user?.uid===actor&&currentView==="operations"&&canOpenPlannerView("guests")&&!unsavedChanges&&!venueDraftSession?.pending&&saveRevision===revision;
          if(!ready())throw Error("Finish saving changes before opening a guest record.");
          const fresh=await plannerFirestore.refreshGuestsForAttendance(actor,ready);
          if(!ready())throw Error("Organizer session or planning data changed.");
          db.guests=fresh;
          if(!active(fresh).some(g=>g.id===id))throw Error("This guest is no longer active. Refresh the map.");
          selectedId=id;recordModalOpen=true;switchPlanner("guests",false);
        }
      });
    }).catch(()=>{if(host?.isConnected)host.textContent="Attendance map unavailable. Reopen Wedding-day operations to retry.";});
  }
}
function renderWebsiteImages(){
  root.innerHTML=header("Website images","Manage every guest-facing visual in one place.")+
    '<section class="planner-card wedding-media-editor" id="home-media-editor"></section>';
  const panel=root.querySelector("#home-media-editor");
  mountMediaEditor(panel,ALL_MEDIA_SLOTS).catch(error=>{if(panel?.isConnected)panel.textContent="Visual editor unavailable: "+error.message;});
}
function venueGuests(){return active(db.guests).map(g=>({id:g.id,name:g.name,side:g.side,rsvp:g.rsvp,seats:g.seats,confirmed:g.confirmed,table:g.table}));}
async function getVenueDraftState(){
  const actor=plannerFirestore.user?.uid;
  if(!canOpenPlannerView("venue"))throw Error("Venue access is restricted.");
  let state=venueDraftSession;
  if(!state||state.actor!==actor){
    state={actor,revision:0,editVersion:0,plan:null,assignments:[],dirty:false,pending:false,cloud:false,status:"Draft only. Export JSON to keep a copy."};
    venueDraftSession=state;
  }
  // Recheck clean drafts on entry. Never replace unsaved work or a pending
  // save, even when another organizer has already saved a newer revision.
  if(remoteActive&&actor&&!state.dirty&&!state.pending&&!state.loading){
    const editVersion=state.editVersion;
    state.loading=plannerFirestore.loadVenueDraft(actor).then(result=>{
      if(venueDraftSession!==state||state.dirty||state.pending||state.editVersion!==editVersion)return;
      state.revision=result.revision;state.plan=result.plan;state.assignments=result.assignments;state.cloud=true;
      state.status=result.plan?"Private saved draft loaded.":"No saved layout yet. Create your working draft.";
    }).catch(()=>{
      if(venueDraftSession!==state||state.dirty||state.pending||state.editVersion!==editVersion)return;
      state.cloud=false;state.status="Cloud draft unavailable. Showing last loaded geometry if available. Use Reload saved draft after access is restored.";
    }).finally(()=>{state.loading=null;});
  }
  await state.loading;
  if(venueDraftSession!==state||plannerFirestore.user?.uid!==actor||!canOpenPlannerView("venue"))throw Error("Organizer session changed.");
  return state;
}
function updateVenueDraft(state,plan,assignments){
  if(venueDraftSession!==state||state.pending||!canOpenPlannerView("venue"))throw Error("Draft session changed or save in progress.");
  state.plan=plan;state.assignments=assignments;state.dirty=true;state.editVersion++;
}
async function persistVenueDraft(state,plan,assignments){
  if(venueDraftSession!==state||state.pending||!state.cloud||!canOpenPlannerView("venue"))throw Error("Draft save unavailable or session changed.");
  state.pending=true;
  const editVersion=state.editVersion;
  try{
    state.revision=await plannerFirestore.saveVenueDraft(state.actor,plan,state.revision,assignments);
    if(state.editVersion===editVersion){state.dirty=false;state.status="Private venue draft saved.";}
  }finally{state.pending=false;}
}
async function renderGuestVenueSeats(host,guest){
  try{
    const state=await getVenueDraftState();
    if(!host.isConnected||currentView!=="guests"||selectedId!==guest.id)return;
    const module=await import("./venue-guest-panel.js?v=9");
    let approved=null,approvedUnavailable=false;
    if(remoteActive&&state.actor){try{approved=await plannerFirestore.loadApprovedVenue(state.actor);}catch{approvedUnavailable=true;}}
    if(!host.isConnected||currentView!=="guests"||selectedId!==guest.id||venueDraftSession!==state)return;
    module.mountGuestSeatPanel(host,{
      approved,approvedUnavailable,plan:state.plan,assignments:state.assignments,guest:{id:guest.id,archived:guest.archived},guests:venueGuests(),
      isDirty:()=>state.dirty,
      onChange:assignments=>updateVenueDraft(state,state.plan,assignments),
      save:state.cloud?()=>persistVenueDraft(state,state.plan,state.assignments):null
    });
  }catch(error){if(host.isConnected)host.textContent="Venue seats unavailable. "+(error?.message||"Try reopening the record.");}
}
async function renderVenue(){
  root.innerHTML=header("Venue & seating","2D venue design · private working draft")+
    '<div id="venue-designer-host" aria-busy="true">Loading venue designer…</div><div id="venue-approval-host"></div>';
  const host=root.querySelector("#venue-designer-host");
  try{
    const module=await import("./venue-editor.js?v=15");
    const state=await getVenueDraftState();
    if(!host.isConnected||currentView!=="venue"||venueDraftSession!==state||!canOpenPlannerView("venue"))return;
    host.removeAttribute("aria-busy");
    let approvalPanel=null;
    module.mountVenueEditor(host,{
      initialPlan:state.plan,assignments:state.assignments,guests:venueGuests(),legacyTables:active(db.tables).map(t=>({id:t.id,name:t.name,capacity:t.capacity})),dirty:state.dirty,status:state.status,
      onChange:(plan,assignments)=>{updateVenueDraft(state,plan,assignments);approvalPanel?.refresh();},
      reload:()=>{if(venueDraftSession!==state||state.pending)return;if(state.dirty&&!confirm("Reload the saved venue draft and discard unsaved changes? Export geometry first; guest seat assignments are not included in exports."))return;venueDraftSession=null;renderVenue();},
      alternatives:state.cloud?{
        list:()=>plannerFirestore.listVenueAlternatives(state.actor),
        load:(id,revision)=>plannerFirestore.loadVenueAlternative(state.actor,id,revision),
        save:(id,name,plan,assignments,revision)=>plannerFirestore.saveVenueAlternative(state.actor,id,name,plan,assignments,revision)
      }:null,
      save:state.cloud?async(plan,assignments)=>{try{await persistVenueDraft(state,plan,assignments);}finally{approvalPanel?.refresh();}}:null
    });
    if(state.cloud&&organizerRole==="owner"&&remoteActive){
      const approvalHost=root.querySelector("#venue-approval-host");
      const approvalModule=await import("./venue-approval.js?v=1");
      if(!approvalHost?.isConnected||venueDraftSession!==state||currentView!=="venue"||organizerRole!=="owner")return;
      approvalPanel=approvalModule.mountVenueApproval(approvalHost,{
        getSavedRevision:()=>venueDraftSession===state&&!state.dirty&&!state.pending&&!unsavedChanges&&organizerRole==="owner"?state.revision:0,
        run:async payload=>{
          if(venueDraftSession!==state||state.dirty||state.pending||unsavedChanges||organizerRole!=="owner"||payload.draftRevision!==state.revision)throw Error("Save the current draft before reviewing.");
          state.pending=true;host.inert=true;
          try{return (await callWeddingFunction("reviewVenuePublication")(payload)).data;}
          finally{state.pending=false;host.inert=false;}
        }
      });
    }
  }catch(error){if(host.isConnected){host.removeAttribute("aria-busy");host.textContent="Venue draft could not load. "+(error?.message||"Reopen this section to retry.");}}
}
function renderCurrent() {
  selectedId = selectedId && currentView!=="overview" ? selectedId : selectedId;
  if(currentView==="overview")renderOverview();
  else if(currentView==="settings")renderSettings();
  else if(currentView==="guestguide")renderGuestGuide();
  else if(currentView==="visuals")renderWebsiteImages();
  else if(currentView==="budget")renderBudget();
  else if(currentView==="photos")renderPhotoArchive();
  else if(currentView==="reports")renderReports();
  else if(currentView==="operations")renderOperations();
  else if(currentView==="venue")renderVenue();
  else if(currentView==="tables"&&approvedVenueState.status!=="legacy"){root.innerHTML=header("Reception seating","Tables and chairs are configured in Venue & seating.")+(approvedSeatingCard(approvedProjection())||seatingNotice());bindJumps();}
  else renderEntity(currentView);
  window.WeddingEntrance?.enter(root);
}
function switchPlanner(view,clear=true){
  if(venueDraftSession?.pending){const picker=document.getElementById("planner-mobile-section");if(picker)picker.value=currentView;return;}
  if(!["overview","settings","guestguide","visuals","budget","photos","reports","operations","venue",...Object.keys(schemas)].includes(view))view="overview";
  if(remoteActive&&!canOpenPlannerView(view)){alert("This section is not available to your organizer role.");return;}
  if(["budget","contributions"].includes(view) && organizerRole==="coordinator")view="vendors";
  const previousView=currentView;
  if(previousView!==view)archiveLoadSequence++;
  currentView=view;if(clear){selectedId=null;search="";showArchived=false;recordModalOpen=false;savingsModalOpen=false;guestFilter="All";paymentVendorPrefill=""}
  const navView=["vendors","expenses","contributions"].includes(view)?"budget":view==="tables"?"guests":view;
  document.querySelectorAll("[data-planner-view]").forEach(button=>{
    const active=button.dataset.plannerView===navView;
    button.classList.toggle("active",active);
    if(active)button.setAttribute("aria-current","page");
    else button.removeAttribute("aria-current");
  });
  const mobileSelector=document.getElementById("planner-mobile-section");
  if(mobileSelector && mobileSelector.value!==navView) mobileSelector.value=navView;
  if(remoteActive&&organizerRole!=="finance"&&["guests","tables","reports","operations"].includes(view)){
    root.innerHTML=header("Loading seating…","Checking the approved venue layout.")+'<p role="status" class="planner-muted">Reading the seating source from Firebase…</p>';
    void refreshApprovedSeating().then(ok=>{if(ok&&currentView===view)renderCurrent();});
  }else renderCurrent();
  if(previousView!==view&&document.body.dataset.activeView==="planner"){
    // Do not inherit a deep scroll position from a different planner section.
    const workspace=document.getElementById("planner-workspace");
    const header=document.querySelector(".site-header");
    const picker=document.querySelector(".planner-mobile-section-picker");
    const headerHeight=header?.getBoundingClientRect().height||0;
    const pickerHeight=picker?.getBoundingClientRect().height||0;
    if(workspace&&workspace.getBoundingClientRect().top<headerHeight+pickerHeight+12)
      window.scrollTo({top:Math.max(0,window.scrollY+workspace.getBoundingClientRect().top-headerHeight-pickerHeight-12),behavior:"instant"});
  }
  const sidebar=document.querySelector(".planner-sidebar");
  const selectedNav=sidebar?.querySelector(".planner-nav.active");
  if(sidebar&&selectedNav&&sidebar.clientHeight>0){
    const rail=sidebar.getBoundingClientRect(),item=selectedNav.getBoundingClientRect();
    if(item.top<rail.top+8)sidebar.scrollTop+=item.top-rail.top-8;
    else if(item.bottom>rail.bottom-8)sidebar.scrollTop+=item.bottom-rail.bottom+8;
  }
}
document.querySelectorAll("[data-planner-view]").forEach(b=>b.addEventListener("click",()=>switchPlanner(b.dataset.plannerView)));
document.getElementById("planner-mobile-section")?.addEventListener("change",event=>{
  switchPlanner(event.target.value);
});

function updateToolbar(){
  const strong=document.querySelector(".planner-toolbar strong");
  if(strong)strong.textContent="Angela & Joseph · "+dateLabel(db.settings.date);
  // Only the completed Firebase write may mark the planner synced.
}

document.getElementById("planner-export").addEventListener("click",()=>{
  if(remoteActive&&organizerRole!=="owner"){alert("Use the role-specific Reports section instead.");return;}
  if(!confirm("Download the complete private planning backup? Store it securely."))return;
  const blob=new Blob([JSON.stringify(db,null,2)],{type:"application/json"});
  const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download="mywedding-planner-backup-"+todayISO()+".json";a.click();setTimeout(()=>URL.revokeObjectURL(url),500);
});
document.getElementById("planner-import").addEventListener("click",()=>document.getElementById("planner-import-file").click());
document.getElementById("planner-import-file").addEventListener("change",async e=>{
  const file=e.target.files?.[0];if(!file)return;
  try{
    const parsed=JSON.parse(await file.text());
    if(!parsed||parsed.version!==VERSION||!parsed.settings||!Array.isArray(parsed.guests))throw new Error();
    if(!confirm("Replace this browser's current demo data with the imported backup?"))return;
    db=parsed;save();selectedId=null;search="";renderCurrent();updateToolbar();
  }catch{alert("That file is not a compatible MyWedding planner backup.");}
  e.target.value="";
});
document.getElementById("planner-reset").addEventListener("click",async()=>{
  if(remoteActive){
    if(organizerRole!=="owner")return;
    if(unsavedChanges||venueDraftSession?.pending||venueDraftSession?.dirty){alert("Finish or export your changes before clearing planning data.");return;}
    try{const actor=plannerFirestore.user?.uid;const [approved,draft,alternatives]=await Promise.all([plannerFirestore.loadApprovedVenue(actor),plannerFirestore.loadVenueDraft(actor),plannerFirestore.listVenueAlternatives(actor)]);if(approved||draft.plan||alternatives.length){alert("Planning reset is disabled while saved venue layouts exist. This prevents leaving seating assignments linked to deleted guests.");return;}}catch{alert("Could not verify saved venue layouts. Planning reset was not performed.");return;}
    const verified=prompt(
      "This permanently clears Planning Studio event details, guests, suppliers, expenses, payments, contribution history, reception tables, checklist, timeline, decisions and team records. Budget headings stay but reset to ₱0.\n\nType CLEAR to continue."
    );
    if(verified!=="CLEAR")return;
    const button=document.getElementById("planner-reset");
    button.disabled=true;
    const token=window.WeddingUI?.begin(
      "Clearing Planning Studio…",
      "Removing the current Firebase planning records.",
      {blocking:true,delay:100}
    );
    setSyncState("RESETTING");
    try{
      db=await plannerFirestore.reset(seed());
      selectedId=null;search="";showArchived=false;
      switchPlanner("overview");
      updateToolbar();
      setSyncState("FIREBASE SYNCED");
      alert("Planning Studio is clear. You can now enter your wedding details from scratch.");
    }catch(error){
      console.error("Planning Studio reset failed",error);
      setSyncState("RESET ERROR",true);
      alert("Planning Studio could not be cleared. No successful reset was confirmed.\n\n"+(error?.message||"Unknown reset error"));
    }finally{
      button.disabled=organizerRole!=="owner";
      if(token)window.WeddingUI?.end(token);
    }
    return;
  }
  if(!confirm("Clear the local planner data in this browser?"))return;
  db=seed();save();selectedId=null;search="";switchPlanner("overview");updateToolbar();
});

function lockPlanner(message="Sign in with your organizer Google account to open the wedding workspace.", canSignIn=true) {
  remoteActive=false;
  venueDraftSession=null;approvedReadSequence++;approvedVenueState={status:"legacy",snapshot:null};approvedModule=null;
  archiveLoadSequence++;
  root.replaceChildren();
  issuedInvitationLink="";issuedInvitationMessage="";
  document.dispatchEvent(new CustomEvent("wedding:organizer-access",{detail:{authorized:false}}));
  const gate=document.getElementById("planner-access-gate");
  const shell=document.getElementById("planner-secure-shell");
  const button=document.getElementById("planner-firebase-login");
  const copy=document.getElementById("planner-access-message");
  document.getElementById("view-planner")?.classList.remove("planner-authenticated");
  if(shell){
    shell.hidden=true;
    shell.setAttribute("aria-hidden","true");
  }
  if(gate){
    gate.hidden=false;
    gate.removeAttribute("aria-hidden");
  }
  if(copy) copy.textContent=message;
  if(button){
    button.disabled=!canSignIn;
    button.onclick=async()=>{
      button.disabled=true;
      if(copy)copy.textContent="Opening secure Google sign-in…";
      const token=window.WeddingUI?.begin("Signing you in…","Opening secure Google organizer access.",{blocking:true,delay:120});
      try{await plannerFirestore.signIn();}
      catch(error){
        if(copy)copy.textContent=error?.message||"Sign-in failed.";
        button.disabled=false;
      }finally{
        if(token)window.WeddingUI?.end(token);
      }
    };
  }
}

function unlockPlanner() {
  document.dispatchEvent(new CustomEvent("wedding:organizer-access",{detail:{authorized:true}}));
  const gate=document.getElementById("planner-access-gate");
  const shell=document.getElementById("planner-secure-shell");
  if(gate){
    gate.hidden=true;
    gate.setAttribute("aria-hidden","true");
  }
  document.getElementById("view-planner")?.classList.add("planner-authenticated");
  if(shell){
    shell.hidden=false;
    shell.removeAttribute("aria-hidden");
    shell.classList.remove("planner-shell-enter");
    void shell.offsetWidth;
    shell.classList.add("planner-shell-enter");
  }
}

function applyRoleUI(role){
  organizerRole=role;
  document.querySelectorAll("[data-planner-view]").forEach(btn=>{
    btn.hidden=!canOpenPlannerView(btn.dataset.plannerView,role);
  });
  document.querySelectorAll("#planner-mobile-section option").forEach(option=>{
    const restricted=!canOpenPlannerView(option.value,role);
    option.hidden=restricted;
    option.disabled=restricted;
  });
  document.querySelectorAll(".studio-nav-group").forEach(group=>{group.hidden=![...group.querySelectorAll("[data-planner-view]")].some(btn=>!btn.hidden);});
  document.querySelectorAll("#planner-mobile-section optgroup").forEach(group=>{group.hidden=![...group.querySelectorAll("option")].some(option=>!option.hidden);group.disabled=group.hidden;});
  let signout=document.getElementById("planner-signout");
  if(!signout){
    signout=document.createElement("button");
    signout.type="button";signout.id="planner-signout";
    signout.className="button outlined planner-compact";
    signout.textContent="Sign out";
    document.querySelector(".planner-toolbar-actions")?.appendChild(signout);
    signout.addEventListener("click",async()=>{if(unsavedChanges||venueDraftSession?.pending){alert("Finish saving before signing out.");return;}if(venueDraftSession?.dirty&&!confirm("Sign out and discard unsaved venue changes? Export your draft first if you want to keep it."))return;await plannerFirestore.signOut();});
  }
  signout.hidden=false;
  let retry=document.getElementById("planner-retry-save");
  if(!retry){retry=document.createElement("button");retry.type="button";retry.id="planner-retry-save";retry.className="button outlined planner-compact";retry.textContent="Retry save";retry.hidden=true;document.querySelector(".planner-toolbar-actions")?.appendChild(retry);retry.addEventListener("click",async()=>{retry.disabled=true;try{await save()}finally{retry.disabled=false}})}
  const exportButton=document.getElementById("planner-export");if(exportButton){exportButton.hidden=role!=="owner";exportButton.disabled=role!=="owner";}
  const reset=document.getElementById("planner-reset");
  if(reset){
    reset.hidden=role!=="owner";
    reset.disabled=role!=="owner";
  }
  const toolbar=document.querySelector(".planner-toolbar strong");
  if(toolbar&&organizerProfile){
    toolbar.textContent="Angela & Joseph · "+dateLabel(db.settings.date)+" · "+(organizerProfile.displayName||organizerProfile.email||role);
  }
}

async function initializePlanner(){
  lockPlanner("Connecting securely to Firebase…",false);

  if(!plannerFirestore.enabled){
    lockPlanner("Firebase planner access is not configured yet. Ask the site owner to finish App Check setup.",false);
    return;
  }

  document.getElementById("planner-import").disabled=true;
  document.getElementById("planner-reset").disabled=true;
  document.querySelector(".planner-toolbar small").textContent="Connecting securely to Firebase…";
  setSyncState("FIREBASE CONNECTING");

  let initialToken=window.WeddingUI?.begin(
    "Connecting Wedding Studio…",
    "Checking your organizer session.",
    {blocking:false,delay:300}
  );

  plannerFirestore.onAuth(async user=>{
    const token=initialToken || window.WeddingUI?.begin(
      user?"Loading wedding plan…":"Updating organizer session…",
      user?"Reading the latest Firebase planning records.":"Checking sign-in status.",
      {blocking:false,delay:300}
    );
    initialToken=null;

    if(!user){
      ++saveRevision;unsavedChanges=false;
      organizerProfile=null;organizerRole="local";db=seed();localStorage.removeItem(STORAGE_KEY);
      document.getElementById("planner-signout")?.remove();
      setSyncState("SIGN-IN REQUIRED");
      lockPlanner("Sign in with an authorized organizer Google account to open the wedding workspace.",true);
      if(token)window.WeddingUI?.end(token);
      return;
    }
    try{
      if(token)window.WeddingUI?.update(token,"Loading wedding plan…","Reading guests, expenses, suppliers, payments and tasks in parallel.");
      organizerProfile=await plannerFirestore.organizerProfile(user);
      db=await plannerFirestore.load(seed());
      if(!Array.isArray(db.expenses))db.expenses=[];
      const applyCivilWedding=!String(db.settings.ceremony||"").trim();
      if(applyCivilWedding)db.settings.ceremony="Civil wedding";
      localStorage.removeItem(STORAGE_KEY);
      remoteActive=true;approvedReadSequence++;approvedVenueState={status:"unavailable",snapshot:null};approvedModule=null;
      if(applyCivilWedding)plannerFirestore.queue(db).catch(error=>console.warn("Could not save civil-wedding default:",error?.code||error));
      applyRoleUI(organizerProfile.role);
      selectedId=null;search="";showArchived=false;
      updateToolbar();
      setSyncState("FIREBASE SYNCED");
      unlockPlanner();
      switchPlanner("overview");
    }catch(error){
      console.error(error);
      await plannerFirestore.signOut().catch(()=>{});
      lockPlanner(error?.message||"This account cannot access the wedding planner.",true);
    }finally{
      if(token)window.WeddingUI?.end(token);
    }
  });
}

initializePlanner();
})();