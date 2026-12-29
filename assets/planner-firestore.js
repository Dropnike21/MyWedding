import { guestAccessConfig } from "./guest-config.js?v=20261119-guestdetails1";
import { getWeddingClient, enableAppCheck } from "./firebase-services.js?v=20261119-guestdetails1";
import {
  GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/13.1.0/firebase-auth.js";
import {
  getFirestore, doc, getDoc, getDocFromServer, getDocs, getDocsFromServer, collection, setDoc, writeBatch, runTransaction,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/13.1.0/firebase-firestore.js";

import {verifyCheckInWrite} from "./planner-checkin.js?v=1";

const WEDDING_ID = "main";
const DEFAULT_OWNER_EMAILS = new Set([
  "babaynike2013@gmail.com",
  "josephsixson@mcstayuman.edu.ph",
  "nungaygela@gmail.com",
]);
const COLLECTIONS = ["guests","vendors","expenses","payments","tasks","timeline","decisions","team","budgetCategories","contributions","tables"];

function sanitize(value) {
  if (Array.isArray(value)) return value.map(sanitize);
  if (value && typeof value === "object" && !(value instanceof Date)) {
    const out = {};
    for (const [k,v] of Object.entries(value)) {
      if (v !== undefined) out[k] = sanitize(v);
    }
    return out;
  }
  return value;
}

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object") {
    const out = {};
    for (const key of Object.keys(value).sort()) out[key] = canonical(value[key]);
    return out;
  }
  return value;
}

function stable(value) {
  return JSON.stringify(canonical(sanitize(value)));
}

function collectionMap(data) {
  const map = new Map();
  for (const item of data || []) map.set(item.id, sanitize(item));
  return map;
}

export class PlannerFirestoreStore {
  constructor() {
    this.enabled = Boolean(guestAccessConfig.plannerEnabled && guestAccessConfig.appCheckSiteKey);
    this.role = null;
    this.user = null;
    this.shadow = null;
    this.db = null;
    this.auth = null;
    this.pending = Promise.resolve();
    this.publicDetailsError = null;
  }

  prepare() {
    if (!this.enabled) return null;
    enableAppCheck();
    const client = getWeddingClient();
    this.db = getFirestore(client.app);
    this.auth = client.auth;
    return this.auth;
  }

  onAuth(callback) {
    const auth = this.prepare();
    if (!auth) return () => {};
    return onAuthStateChanged(auth,user=>{
      if(!user||this.user?.uid!==user.uid){this.user=null;this.role=null;this.shadow=null;this.publicDetailsError=null;}
      return callback(user);
    });
  }

  async signIn() {
    const auth = this.prepare();
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: "select_account" });
    return signInWithPopup(auth, provider);
  }

  async signOut() {
    await this.pending.catch(()=>{});
    const auth = this.prepare();
    this.user=null;this.role=null;this.shadow=null;
    return signOut(auth);
  }

  async organizerProfile(user) {
    if (!this.db) this.prepare();

    const email = String(user.email || "").toLowerCase();
    if (user.emailVerified && DEFAULT_OWNER_EMAILS.has(email)) {
      this.user = user;
      this.role = "owner";
      return {
        uid: user.uid,
        email: user.email || "",
        displayName: user.displayName || "Wedding Owner",
        active: true,
        role: "owner",
        defaultOwner: true,
      };
    }

    const snap = await getDoc(doc(this.db,"organizers",user.uid));
    if (!snap.exists()) throw new Error("This Google account is not registered as a wedding organizer.");
    const profile = snap.data();
    if (profile.active !== true) throw new Error("This organizer account is inactive.");
    if (!["owner","coordinator","finance"].includes(profile.role)) throw new Error("This organizer role is invalid.");
    this.user = user;
    this.role = profile.role;
    return { uid:user.uid,email:user.email||"",displayName:user.displayName||"",...profile };
  }

  async load(seedData) {
    if (!this.user) throw new Error("Organizer sign-in required.");
    const weddingRef = doc(this.db,"weddings",WEDDING_ID);
    const weddingSnap = await getDoc(weddingRef);

    if (!weddingSnap.exists()) {
      if (this.role !== "owner") throw new Error("The wedding workspace has not been initialized by an owner yet.");
      await this.initialize(seedData);
      this.shadow = structuredClone(seedData);
      return structuredClone(seedData);
    }

    const base = weddingSnap.data();
    const data = {
      version: seedData.version,
      settings: { ...seedData.settings, ...(base.settings||{}) },
      guests: [], vendors: [], expenses: [], payments: [], tasks: [], timeline: [], decisions: [], team: [],
      budgetCategories: [], contributions: [], tables: []
    };

    const collectionSnaps = await Promise.all(
      COLLECTIONS.filter(name=>name!=="contributions"||this.role!=="coordinator").map(name =>
        getDocs(collection(this.db,"weddings",WEDDING_ID,name))
          .then(snap => [name,snap])
          .catch(error => {
            // Expenses is a newly introduced collection. During rollout, let
            // older published rules keep the rest of Wedding Studio usable.
            if (name === "expenses" && String(error?.code || "").includes("permission-denied")) {
              console.warn("Wedding Expenses rules are not published yet.");
              return [name,null];
            }
            throw error;
          })
      )
    );
    for (const [name,snap] of collectionSnaps) {
      data[name] = snap
        ? snap.docs.map(x => ({ id:x.id, ...x.data() }))
            .map(({createdAt,updatedAt,...rest})=>rest)
            .filter(record => record.cleared !== true)
        : [];
    }

    if (!data.budgetCategories.length) data.budgetCategories = structuredClone(seedData.budgetCategories);
    this.shadow = structuredClone(data);
    // Keep the published, non-private date in sync on owner login.
    // This is deliberately best-effort: a missing published rule must not
    // block the private planner from loading.
    if (this.role === "owner") {
      this.publishPublicDetails(data.settings).catch(error=>{
        this.publicDetailsError = error;
        console.warn("Public wedding details are pending publication:",error?.code || error);
      });
    }
    return data;
  }

  async refreshGuests() {
    if(!this.user||!this.shadow||!this.db)throw new Error("Organizer sign-in required.");
    await this.pending;
    const snap=await getDocs(collection(this.db,"weddings",WEDDING_ID,"guests"));
    const guests=snap.docs.map(x=>({id:x.id,...x.data()}))
      .map(({createdAt,updatedAt,...rest})=>rest).filter(record=>record.cleared!==true);
    this.shadow.guests=structuredClone(guests);
    return guests;
  }

  publicProjection(settings) {
    const date=String(settings?.date || "").trim();
    if (date && !/^20[0-9]{2}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$/.test(date))
      throw new Error("Select a valid wedding date before publishing public details.");
    const rawMode=String(settings?.rsvpMode || "Both");
    const rsvpMode=["Both","Messenger only","Website only"].includes(rawMode)?rawMode:"Both";
    const sourceGuide=settings?.guestGuide || {};
    const guideText=key=>String(sourceGuide[key] || "").trim().slice(0,1200);
    const guestGuide={
      attire:guideText("attire"),
      whatToWear:guideText("whatToWear"),
      whatToBring:guideText("whatToBring"),
      preparation:guideText("preparation"),
      arrival:guideText("arrival"),
      venueInstructions:guideText("venueInstructions"),
      transportParking:guideText("transportParking"),
      reminders:guideText("reminders"),
      contact:guideText("contact"),
    };
    return {
      date,
      dateTentative:settings?.dateConfirmed!==true,
      ceremony:String(settings?.ceremony || "").trim().slice(0,80),
      venueName:String(settings?.venue || "").trim().slice(0,120),
      city:String(settings?.city || "").trim().slice(0,120),
      venueTentative:settings?.venueConfirmed!==true,
      rsvpMode,
      rsvpDeadline:/^20\d{2}-\d{2}-\d{2}$/.test(settings?.rsvpDeadline||"")?settings.rsvpDeadline:"",
      guestGuide,
    };
  }

  async publishPublicDetails(settings) {
    if (this.role !== "owner" || !this.db || !this.user) return false;
    const details=this.publicProjection(settings);
    const ref=doc(this.db,"publicWeddingDetails","current");
    const snap=await getDoc(ref);
    if (snap.exists() && Object.keys(details).every(key=>stable(snap.data()[key]) === stable(details[key]))) {
      this.publicDetailsError=null;
      return true;
    }
    await setDoc(ref,{...details,updatedAt:serverTimestamp()});
    this.publicDetailsError=null;
    return true;
  }

  async initialize(seedData) {
    if (this.role !== "owner") throw new Error("Only the owner can initialize the wedding workspace.");
    const batch = writeBatch(this.db);
    batch.set(doc(this.db,"weddings",WEDDING_ID), {
      settings:sanitize(seedData.settings),
      version:seedData.version,
      createdAt:serverTimestamp(),
      updatedAt:serverTimestamp()
    });
    for (const name of COLLECTIONS) {
      for (const record of seedData[name] || []) {
        batch.set(doc(this.db,"weddings",WEDDING_ID,name,record.id), {
          ...sanitize(record), createdAt:serverTimestamp(), updatedAt:serverTimestamp()
        });
      }
    }
    batch.set(doc(collection(this.db,"weddings",WEDDING_ID,"audit")), {
      actorUid:this.user.uid, role:this.role, action:"initialize", sections:COLLECTIONS,
      at:serverTimestamp()
    });
    await batch.commit();
    this.publishPublicDetails(seedData.settings).catch(error=>{
      this.publicDetailsError=error;
      console.warn("Public wedding details are pending publication:",error?.code || error);
    });
  }

  async reset(seedData) {
    if (this.role !== "owner" || !this.db || !this.user) {
      throw new Error("Only a signed-in wedding owner can clear Planning Studio.");
    }

    const blank = structuredClone(seedData);
    const snapshots = await Promise.all(
      COLLECTIONS.map(name => getDocs(collection(this.db,"weddings",WEDDING_ID,name)))
    );
    const refs = snapshots.flatMap(snapshot => snapshot.docs.map(item => item.ref));

    // Firestore batches support at most 500 writes. Keep reset batches below
    // that limit so a large guest list can still be cleared safely.
    for (let i=0; i<refs.length; i+=400) {
      const chunk = refs.slice(i,i+400);
      const deleteBatch = writeBatch(this.db);
      for (const ref of chunk) deleteBatch.delete(ref);
      try {
        await deleteBatch.commit();
      } catch(error) {
        // Older live rules denied deletes. Replace each document with a
        // content-free tombstone instead; load() filters these records out.
        if (!String(error?.code || "").includes("permission-denied")) throw error;
        const clearBatch = writeBatch(this.db);
        for (const ref of chunk) {
          clearBatch.set(ref, {
            cleared:true,
            archived:true,
            updatedAt:serverTimestamp()
          });
        }
        await clearBatch.commit();
      }
    }

    const batch = writeBatch(this.db);
    batch.set(doc(this.db,"weddings",WEDDING_ID), {
      settings:sanitize(blank.settings),
      version:blank.version,
      updatedAt:serverTimestamp()
    }, {merge:true});

    // Keep the standard budget headings, but reset every allocation to zero.
    for (const record of blank.budgetCategories || []) {
      batch.set(doc(this.db,"weddings",WEDDING_ID,"budgetCategories",record.id), {
        ...sanitize(record),
        createdAt:serverTimestamp(),
        updatedAt:serverTimestamp()
      });
    }

    batch.set(doc(collection(this.db,"weddings",WEDDING_ID,"audit")), {
      actorUid:this.user.uid,
      role:this.role,
      action:"reset",
      sections:["settings",...COLLECTIONS],
      at:serverTimestamp()
    });
    await batch.commit();

    this.shadow = structuredClone(blank);
    this.publicDetailsError = null;
    return structuredClone(blank);
  }

  venueDraftRef(actorUid){
    if(!actorUid||this.user?.uid!==actorUid||this.auth?.currentUser?.uid!==actorUid||!["owner","coordinator"].includes(this.role))throw Error("Authorized organizer session required.");
    return doc(this.db,"weddings",WEDDING_ID,"venueDrafts","working");
  }

  async loadVenueDraft(actorUid){
    const ref=this.venueDraftRef(actorUid);
    const snap=await getDocFromServer(ref);
    this.venueDraftRef(actorUid);
    if(!snap.exists())return {revision:0,plan:null,assignments:[]};
    const data=snap.data();
    if(!Number.isSafeInteger(data.revision)||data.revision<1||typeof data.geometry!=="string")throw Error("Invalid saved venue draft.");
    return {revision:data.revision,plan:JSON.parse(data.geometry),assignments:JSON.parse(data.assignments||"[]")};
  }

  async saveVenueDraft(actorUid,plan,expectedRevision,assignments=[]){
    const ref=this.venueDraftRef(actorUid);
    const geometry=JSON.stringify(plan),seating=JSON.stringify(assignments);
    if(new TextEncoder().encode(seating).length>100000)throw Error("Draft seating limit exceeded.");
    if(new TextEncoder().encode(geometry).length>350000)throw Error("Draft is too large for cloud saving. Export it as JSON instead.");
    if(!Number.isSafeInteger(expectedRevision)||expectedRevision<0)throw Error("Invalid draft revision.");
    return runTransaction(this.db,async transaction=>{
      this.venueDraftRef(actorUid);
      const snap=await transaction.get(ref);
      const revision=snap.exists()?snap.data().revision:0;
      if(revision!==expectedRevision)throw Error("Another organizer saved a newer draft. Export your changes before reloading.");
      this.venueDraftRef(actorUid);
      transaction.set(ref,{revision:revision+1,geometry,assignments:seating,updatedBy:actorUid,updatedAt:serverTimestamp()});
      return revision+1;
    });
  }

  async refreshGuestsForAttendance(actorUid,canApply){
    this.venueDraftRef(actorUid);
    const pending=this.pending,shadow=this.shadow;
    if(!shadow||!canApply())throw Error("Organizer session unavailable.");
    await pending;
    const snap=await getDocsFromServer(collection(this.db,"weddings",WEDDING_ID,"guests"));
    this.venueDraftRef(actorUid);
    if(!canApply()||this.pending!==pending||this.shadow!==shadow)throw Error("Planning data changed; reopen the guest record.");
    const guests=snap.docs.map(d=>({...d.data(),id:d.id})).map(({createdAt,updatedAt,...rest})=>rest).filter(g=>g.cleared!==true);
    shadow.guests=structuredClone(guests);
    return guests;
  }

  async readVenueAttendance(actorUid){
    this.venueDraftRef(actorUid);
    // Read directly from the server; do not update shadow or queued writes.
    const [snapshot,guests]=await Promise.all([this.loadApprovedVenue(actorUid),getDocsFromServer(collection(this.db,"weddings",WEDDING_ID,"guests"))]);
    this.venueDraftRef(actorUid);
    return {snapshot,guests:guests.docs.map(d=>{const g=d.data();return {id:d.id,name:g.name,seats:g.seats,confirmed:g.confirmed,rsvp:g.rsvp,checkedIn:g.checkedIn,archived:g.archived,cleared:g.cleared};})};
  }

  async loadApprovedVenue(actorUid){
    this.venueDraftRef(actorUid);
    const ref=doc(this.db,"weddings",WEDDING_ID,"venueApproved","current"),snap=await getDocFromServer(ref);
    this.venueDraftRef(actorUid);
    if(!snap.exists())return null;
    const v=snap.data();
    if(!Number.isSafeInteger(v.revision)||v.revision<1||typeof v.geometry!=="string"||typeof v.assignments!=="string")throw Error("Invalid approved seating snapshot.");
    return {revision:v.revision,plan:JSON.parse(v.geometry),assignments:JSON.parse(v.assignments)};
  }

  venueAlternativeRef(actorUid,id){
    this.venueDraftRef(actorUid);
    if(!/^layout-[1-6]$/.test(id))throw Error("Invalid layout slot.");
    return doc(this.db,"weddings",WEDDING_ID,"venueAlternatives",id);
  }

  async listVenueAlternatives(actorUid){
    this.venueDraftRef(actorUid);
    const snap=await getDocsFromServer(collection(this.db,"weddings",WEDDING_ID,"venueAlternatives"));
    this.venueDraftRef(actorUid);
    return snap.docs.filter(d=>/^layout-[1-6]$/.test(d.id)).map(d=>{
      const v=d.data();
      if(!Number.isSafeInteger(v.revision)||v.revision<1||typeof v.name!=="string")throw Error("Invalid saved alternative.");
      return {id:d.id,name:v.name,revision:v.revision};
    });
  }

  async loadVenueAlternative(actorUid,id,expectedRevision){
    const ref=this.venueAlternativeRef(actorUid,id),snap=await getDocFromServer(ref);
    this.venueAlternativeRef(actorUid,id);
    if(!snap.exists()||snap.data().revision!==expectedRevision)throw Error("This alternative changed. Refresh the layout list.");
    const v=snap.data();
    return {name:v.name,plan:JSON.parse(v.geometry),assignments:JSON.parse(v.assignments)};
  }

  async saveVenueAlternative(actorUid,id,name,plan,assignments,expectedRevision){
    const ref=this.venueAlternativeRef(actorUid,id),geometry=JSON.stringify(plan),seating=JSON.stringify(assignments);
    name=String(name||"").trim();
    if(!name||name.length>80)throw Error("Enter a layout name up to 80 characters.");
    if(new TextEncoder().encode(geometry).length>350000||new TextEncoder().encode(seating).length>100000)throw Error("Alternative exceeds the cloud draft size limit.");
    if(!Number.isSafeInteger(expectedRevision)||expectedRevision<0)throw Error("Invalid alternative revision.");
    return runTransaction(this.db,async transaction=>{
      this.venueAlternativeRef(actorUid,id);
      const snap=await transaction.get(ref),revision=snap.exists()?snap.data().revision:0;
      if(revision!==expectedRevision)throw Error("Another organizer changed this alternative. Refresh before replacing it.");
      this.venueAlternativeRef(actorUid,id);
      transaction.set(ref,{name,revision:revision+1,geometry,assignments:seating,updatedBy:actorUid,updatedAt:serverTimestamp()});
      return revision+1;
    });
  }

  canWriteSection(name) {
    if (this.role === "owner") return true;
    if (this.role === "coordinator") return ["guests","vendors","expenses","tasks","timeline","decisions","team","tables"].includes(name);
    if (this.role === "finance") return ["vendors","expenses","payments","budgetCategories","contributions"].includes(name);
    return false;
  }

  queue(data) {
    const snapshot = structuredClone(data);
    const actorUid=this.user?.uid;
    this.pending = this.pending
      .catch(() => {})
      .then(() => {if(!actorUid||this.user?.uid!==actorUid||this.auth?.currentUser?.uid!==actorUid)throw new Error("Organizer session changed before save.");return this.sync(snapshot);});
    return this.pending;
  }

  async sync(data) {
    if (!this.enabled || !this.user || !this.shadow || this.auth?.currentUser?.uid!==this.user.uid) throw new Error("Organizer session is unavailable.");
    const batch = writeBatch(this.db),writes=[],attendanceChecks=[];
    const stage=(ref,value,options)=>{writes.push({ref,value,options});if(options)batch.set(ref,value,options);else batch.set(ref,value);};
    const actor=this.user.uid,shadow=this.shadow;
    const changed = [];

    if (stable(data.settings) !== stable(this.shadow.settings)) {
      if (this.role !== "owner") throw new Error("Only the owner can edit event setup.");
      stage(doc(this.db,"weddings",WEDDING_ID), {
        settings:sanitize(Object.fromEntries(Object.entries(data.settings).filter(([key,value])=>stable(value)!==stable(this.shadow.settings[key])))), version:data.version, updatedAt:serverTimestamp()
      }, {merge:true});
      changed.push("settings");
    }

    for (const name of COLLECTIONS) {
      const before = collectionMap(this.shadow[name]);
      const after = collectionMap(data[name]);
      for (const [id,record] of after) {
        if (stable(record) !== stable(before.get(id))) {
          if (!this.canWriteSection(name)) throw new Error("Your organizer role cannot edit " + name + ".");
          // Write only fields actually edited, preserving newer guest RSVPs
          // and unrelated changes from other organizers.
          const prior=before.get(id);
          const patch=prior
            ? Object.fromEntries(Object.entries(record).filter(([key,value])=>stable(value)!==stable(prior[key])))
            : record;
          const ref=doc(this.db,"weddings",WEDDING_ID,name,id);
          if(name==="guests"&&Object.hasOwn(patch,"checkedIn")&&(!prior||Number(patch.checkedIn??0)!==Number(prior.checkedIn??0)))attendanceChecks.push({ref,prior,patch});
          stage(ref, {
            ...sanitize(patch),
            updatedAt:serverTimestamp(),
            ...(before.has(id)?{}:{createdAt:serverTimestamp()})
          }, {merge:true});
          if (!changed.includes(name)) changed.push(name);
        }
      }
    }

    if (!changed.length) {
      if(this.publicDetailsError&&this.role==="owner"){
        try{const current=await getDoc(doc(this.db,"weddings",WEDDING_ID));await this.publishPublicDetails(current.data()?.settings||data.settings)}catch(error){this.publicDetailsError=error;}
      }
      return;
    }
    stage(doc(collection(this.db,"weddings",WEDDING_ID,"audit")), {
      actorUid:this.user.uid, role:this.role, action:"update", sections:changed, at:serverTimestamp()
    });
    if(attendanceChecks.length){
      await runTransaction(this.db,async tx=>{
        if(this.user?.uid!==actor||this.auth?.currentUser?.uid!==actor||this.shadow!==shadow)throw Error("Organizer session changed before saving attendance.");
        const latest=await Promise.all(attendanceChecks.map(check=>tx.get(check.ref)));
        attendanceChecks.forEach((check,i)=>verifyCheckInWrite(check.prior,latest[i].exists()?latest[i].data():null,check.patch));
        if(this.user?.uid!==actor||this.auth?.currentUser?.uid!==actor||this.shadow!==shadow)throw Error("Organizer session changed before saving attendance.");
        for(const w of writes){if(w.options)tx.set(w.ref,w.value,w.options);else tx.set(w.ref,w.value);}
      });
    }else await batch.commit();
    if(this.user?.uid!==actor||this.shadow!==shadow)throw Error("Organizer session changed after saving.");
    this.shadow = structuredClone(data);
    if (changed.includes("settings") && this.role === "owner") {
      try {
        // Read the merged authoritative settings before publishing: another
        // organizer may have edited a different setting since this tab loaded.
        const current=await getDoc(doc(this.db,"weddings",WEDDING_ID));
        await this.publishPublicDetails(current.data()?.settings||data.settings);
      } catch(error) {
        this.publicDetailsError=error;
        console.warn("Planner saved, but public date/venue has not published:",error?.code || error);
      }
    }
  }
}

export const plannerFirestore = new PlannerFirestoreStore();
