import { guestAccessConfig } from "./guest-config.js?v=20261119-guestdetails1";
import { getGuestClient, callGuestFunction } from "./firebase-services.js?v=20261119-guestdetails1";
import {putPendingPhoto,removePendingPhoto,listPendingPhotos} from "./camera-outbox.js?v=20261225-outbox1";

const form = document.getElementById("invitation-form");
const input = document.getElementById("invitation-code");
const feedback = document.getElementById("invitation-status");
const submit = document.getElementById("check-invitation");
const gate = document.getElementById("camera-gate-wrap");
const cameraSession = document.getElementById("camera-session");
const cameraButton = document.getElementById("start-camera");
const changeCodeButton = document.getElementById("camera-change-code");
const partyLabel = document.getElementById("camera-session-party");
const quotaLabel = document.getElementById("camera-session-quota");
const cameraMessage = document.getElementById("camera-message");
const codeModal = document.getElementById("camera-code-modal");
const codeModalClose = document.getElementById("camera-code-close");
const switchForm = document.getElementById("camera-code-switch-form");
const switchInput = document.getElementById("camera-code-switch-input");
const switchStatus = document.getElementById("camera-code-switch-status");
const invitationLanding=document.getElementById("guest-invitation-landing");
const landingContinue=document.getElementById("guest-invitation-continue");
const landingAnotherCode=document.getElementById("guest-invitation-enter-code");
const landingCode=document.getElementById("guest-invitation-code");
const landingMode=document.getElementById("guest-invitation-mode");
const landingDate=document.getElementById("guest-invitation-date");
const landingDateNote=document.getElementById("guest-invitation-date-note");
const landingStatus=document.getElementById("guest-invitation-status");
const browserTip=document.getElementById("guest-browser-tip");
const browserCopy=document.getElementById("guest-browser-copy");
const browserCopyStatus=document.getElementById("guest-browser-copy-status");
function inAppBrowser(agent=navigator.userAgent){
  return /FBAN|FBAV|FB_IAB|Messenger|Instagram/i.test(agent||"");
}
browserCopy?.addEventListener("click",async()=>{
  if(!CODE_PATTERN.test(pendingLinkCode||""))return;
  const url=new URL(window.location.pathname,window.location.origin);
  url.hash="camera/"+pendingLinkCode;
  try{
    await navigator.clipboard.writeText(url.href);
    if(browserCopyStatus)browserCopyStatus.textContent="Copied. Open your regular browser and paste the link.";
  }catch{
    if(browserCopyStatus)browserCopyStatus.textContent="Copy unavailable. Use Messenger’s menu to open in your browser, or copy the original link from the chat.";
  }
});
const landingDetailsLink=document.getElementById("guest-invitation-details-link");
const landingSeatSummary=document.getElementById("guest-invitation-seat-summary");
const landingDetailsToggle=document.getElementById("guest-invitation-details-toggle");
const landingDetails=document.getElementById("guest-invitation-details");
const landingDetailDate=document.getElementById("guest-detail-date");
const landingDetailCeremony=document.getElementById("guest-detail-ceremony");
const landingDetailVenue=document.getElementById("guest-detail-venue");
const landingDetailCity=document.getElementById("guest-detail-city");
const landingDetailSeats=document.getElementById("guest-detail-seats");
const landingMessenger=document.getElementById("guest-confirmation-messenger");
const landingGuide=document.getElementById("guest-invite-guide");
const landingGuideGrid=document.getElementById("guest-invite-guide-grid");
const landingRsvpForm=document.getElementById("guest-invitation-rsvp");
const landingSeatCopy=document.getElementById("guest-invitation-seat-copy");
const landingSeatWrap=document.getElementById("guest-rsvp-seats-wrap");
const landingSeatSelect=document.getElementById("guest-rsvp-seats");
const landingRsvpStatus=document.getElementById("guest-rsvp-status");
const landingRsvpSave=document.getElementById("guest-rsvp-save");

const CODE_PATTERN = /^[A-HJ-NP-Z2-9]{8}$/;
const normalize = value =>
  String(value || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);
const formatted = code =>
  code.length > 4 ? code.slice(0, 4) + "-" + code.slice(4) : code;

let authApi = null;
let pendingLinkCode = null;
let sessionRestoring = false;
let verificationInProgress = false;
let sessionEpoch = 0;
let cameraAccess = null;
let photoUploadQueue = Promise.resolve();
let queuedPhotoCount = 0;
const scheduledCaptures=new Set();
let restoringOutbox=false;
let guestPollTimer = null;
let guestPollBusy = false;
let landingInvitationDetails = null;
let publishedWeddingDetails = window.WEDDING_PUBLIC_DETAILS || {};
const cameraRequested = () => location.hash === "#camera" || location.hash.startsWith("#camera/");
const secureGuestEnabled = guestAccessConfig.enabled;

function driveUploadsActive() {
  return Boolean(
    secureGuestEnabled && guestAccessConfig.driveUploadsEnabled &&
    cameraAccess?.cameraOpen === true
  );
}

async function uploadBlobToDrive(uploadUrl, blob) {
  const response = await fetch(uploadUrl, {
    method: "PUT",
    headers: {
      "Content-Type": "image/jpeg",
    },
    body: blob,
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new Error("Drive upload failed (" + response.status + ")" + (detail ? ": " + detail.slice(0,160) : ""));
  }
  const data = await response.json();
  if (!data?.id) throw new Error("Drive did not return the uploaded file ID.");
  return data;
}

async function uploadWithReceipt(uploadUrl, blob, uploadId, variant, expectedUid) {
  try {
    return await uploadBlobToDrive(uploadUrl, blob);
  } catch {
    // Do not resend bytes or count a frame just because a browser PUT failed.
    // A server-side lookup can prove that the original transfer completed.
    const receipt = await callUploadFunction("confirmGuestPhotoVariant", {uploadId, variant}, expectedUid);
    if (!receipt?.id) throw new Error("Drive receipt unavailable.");
    return receipt;
  }
}

async function callUploadFunction(name, data, expectedUid) {
  // Never create a fresh anonymous identity during an in-flight photo upload.
  // The backend binds the pending upload to the verified guest UID.
  const { auth } = getGuestClient();
  await auth.authStateReady();
  const user = auth.currentUser;
  if (!expectedUid || !user?.isAnonymous || user.uid !== expectedUid) {
    throw Object.assign(new Error("Guest session unavailable. Reopen the original invitation."), {code:"functions/unauthenticated"});
  }
  await user.getIdToken();
  if (auth.currentUser?.uid !== expectedUid)
    throw Object.assign(new Error("Guest session changed."), {code:"functions/unauthenticated"});
  const fn = callGuestFunction(name);
  try {
    return (await fn(data)).data;
  } catch (error) {
    // A rejected 401 has not executed the handler; refresh once, for the same UID.
    if (error?.code !== "functions/unauthenticated" || auth.currentUser?.uid !== expectedUid) throw error;
    await user.getIdToken(true);
    if (auth.currentUser?.uid !== expectedUid) throw error;
    return (await fn(data)).data;
  }
}

function photoFailureMessage(stage, error) {
  const code = String(error?.code || "");
  if (code.includes("unauthenticated")) return "Camera session expired. Reopen your original invitation. Photo not confirmed.";
  if (code.includes("permission-denied") && stage==="finalization") return "Files transferred; archive confirmation failed. Photo not counted.";
  if (code.includes("permission-denied")) return "Camera access could not be verified. Reopen your invitation. Photo not confirmed.";
  if (code.includes("resource-exhausted")) return "Photo limit or service quota reached. Photo not confirmed.";
  return ({
    preparation:"Could not prepare Drive upload.",
    raw:"Original photo transfer failed.",
    watermarked:"Wedding copy transfer failed.",
    finalization:"Photo confirmation failed."
  }[stage] || "Photo upload failed.") + " Photo not confirmed. Please try again.";
}

function verifiedFilmScope(session){
  return session?.invitationId&&session.revision!==undefined&&session.sessionUid
    ?[session.sessionUid,session.invitationId,session.revision].join(":"):"";
}

async function recoverOrUpload(begin,variant,blob,expectedUid){
  // A recovered capture first asks Drive whether the file already exists.
  // Retry only the SAME resumable session, never create another upload ID.
  if(begin.resuming){
    try{
      const receipt=await callUploadFunction("confirmGuestPhotoVariant",{uploadId:begin.uploadId,variant},expectedUid);
      if(receipt?.id)return receipt;
      throw new Error("Drive receipt unavailable.");
    }catch(error){
      if(error?.code!=="functions/not-found")throw error;
    }
  }
  return uploadWithReceipt(begin[variant].uploadUrl,blob,begin.uploadId,variant,expectedUid);
}

async function uploadCapturedPhoto(detail, session) {
  if (!driveUploadsActive() || !session || cameraAccess !== session) {
    document.dispatchEvent(new CustomEvent("wedding:photo-upload-failed", {
      detail: {localSequence:detail?.localSequence||0,captureId:detail?.captureId,filmScope:detail?.filmScope,message:"Camera session changed. Photo not confirmed. Reopen your invitation."}
    }));
    return null;
  }

  // The film thumbnail itself displays progress. No page-level saving overlay.
  const progress = (value,stage) => {
    if(cameraAccess!==session)return;
    document.dispatchEvent(new CustomEvent("wedding:photo-progress",{
      detail:{localSequence:detail.localSequence,captureId:detail.captureId,filmScope:detail.filmScope,progress:value,stage}
    }));
  };
  progress(8,"preparation");
  let uploadId = "";
  let rawFileId = "";
  let watermarkedFileId = "";
  let stage = "preparation";
  const expectedUid = session.sessionUid;

  try {
    if (!(detail?.rawBlob instanceof Blob) || !(detail?.blob instanceof Blob)) throw new Error("Photo data unavailable.");
    const begin = await callUploadFunction(guestAccessConfig.beginPhotoUploadCallable, {
      ...(detail.captureId?{captureId:detail.captureId}:{}),
      rawBytes: detail.rawBlob.size,
      watermarkedBytes: detail.blob.size,
      orientation: detail.orientation || "portrait",
      effect: detail.filter || "natural",
      camera: detail.facingMode === "user" ? "front" : "back",
      clientCapturedAt: detail.capturedAt || new Date().toISOString(),
    }, expectedUid);
    uploadId = begin.uploadId;

    let finalized=begin.finalized;
    if(!finalized){
      stage = "raw";
      progress(25,"raw");
      const raw = await recoverOrUpload(begin,"raw",detail.rawBlob,expectedUid);
      rawFileId=raw.id;
      stage = "watermarked";
      progress(55,"watermarked");
      const watermarked = await recoverOrUpload(begin,"watermarked",detail.blob,expectedUid);
      watermarkedFileId=watermarked.id;
      stage = "finalization";
      progress(85,"finalization");
      finalized=await callUploadFunction(guestAccessConfig.finalizePhotoUploadCallable,{uploadId,rawFileId,watermarkedFileId},expectedUid);
    }

    if (!finalized?.ok || !finalized.rawFileId || !finalized.watermarkedFileId) throw new Error("Photo confirmation unavailable.");
    // Remove private local image bytes ONLY after the server confirmed a pair.
    if(detail.captureId)await removePendingPhoto(detail.captureId).catch(()=>{});
    if (cameraAccess !== session) return finalized;
    if (cameraAccess) {
      cameraAccess.photosUsed = Number(finalized.photosUsed || cameraAccess.photosUsed || 0);
      cameraAccess.photosRemaining = Number(finalized.photosRemaining ?? cameraAccess.photosRemaining ?? 0);
    }
    if (cameraMessage) {
      cameraMessage.textContent =
        "Memory saved privately · " + finalized.photosRemaining + " frames left";
    }
    document.dispatchEvent(new CustomEvent("wedding:photo-uploaded", {
      detail:{...finalized,localSequence:detail.localSequence,captureId:detail.captureId,filmScope:detail.filmScope}
    }));
    return finalized;
  } catch (error) {
    console.warn("Wedding photo upload failed", stage, error?.code || error?.name || "unknown");
    const code=String(error?.code||"");
    const permanent=code.includes("resource-exhausted")||code.includes("permission-denied")||code.includes("invalid-argument")||code.includes("failed-precondition");
    // Do not discard a recoverable record on an ambiguous network failure.
    // Terminal errors stay visible, and locally retained bytes expire on the next access after 24h.
    const message = photoFailureMessage(stage, error)+(detail.persisted&&!permanent?" Saved on this device; reconnect or reopen the camera to retry.":"");
    if (!detail.captureId && uploadId && !(rawFileId && watermarkedFileId)) {
      callUploadFunction(guestAccessConfig.cancelPhotoUploadCallable, {
        uploadId,
        rawFileId,
        watermarkedFileId,
      }, expectedUid).catch(cancelError => console.warn("Upload cleanup failed", cancelError?.code || "unknown"));
    }
    if (cameraAccess === session) {
      if (cameraMessage) cameraMessage.textContent = message;
      document.dispatchEvent(new CustomEvent("wedding:photo-upload-failed", {
        detail: { localSequence: detail?.localSequence || 0, captureId:detail?.captureId, filmScope:detail?.filmScope, message, stage }
      }));
    }
    throw error;
  }
}

function queueCapturedPhoto(detail, {restored=false}={}) {
  const session=cameraAccess;
  const scope=verifiedFilmScope(session);
  const id=detail.captureId;
  if(id&&scheduledCaptures.has(id))return Promise.resolve();
  if(id)scheduledCaptures.add(id);
  queuedPhotoCount++;
  // Start the IndexedDB write immediately, NOT when the upload reaches the front
  // of the queue. Wait for the transaction to commit before any network transfer.
  const saved=restored?Promise.resolve(true):putPendingPhoto(detail,scope).then(()=>true).catch(()=>false);
  if(restored)document.dispatchEvent(new CustomEvent("wedding:photo-resumed",{
    detail:{...detail,rawBlob:undefined,blob:undefined,filmScope:scope}
  }));
  photoUploadQueue=photoUploadQueue.catch(()=>{}).then(async()=>{
    const persisted=await saved;
    if(!persisted&&cameraAccess===session&&cameraMessage)
      cameraMessage.textContent="Local recovery is unavailable. Keep this browser open until your photographs are saved.";
    const upload=()=>uploadCapturedPhoto({...detail,persisted,filmScope:scope||detail.filmScope},session);
    // Web Locks avoid simultaneous transfers from two tabs when available.
    // The stable server capture ID also protects against duplicate deductions.
    if(id&&navigator.locks?.request)return navigator.locks.request("mywedding-photo:"+id,upload);
    return upload();
  }).finally(()=>{
    if(id)scheduledCaptures.delete(id);
    queuedPhotoCount=Math.max(0,queuedPhotoCount-1);
  });
  return photoUploadQueue;
}
async function restorePhotoOutbox(){
  const session=cameraAccess,scope=verifiedFilmScope(session);
  if(!scope||!driveUploadsActive()||navigator.onLine===false||restoringOutbox)return;
  restoringOutbox=true;
  try{
    const records=await listPendingPhotos(scope);
    if(cameraAccess!==session)return;
    for(const record of records){
      if(scheduledCaptures.has(record.captureId))continue;
      queueCapturedPhoto({...record,filmScope:scope},{restored:true}).catch(()=>{});
    }
  }catch{}finally{restoringOutbox=false;}
}

function show(message, state = "") {
  feedback.textContent = message;
  feedback.className = "invitation-status" + (state ? " is-" + state : "");
}

function quotaText(data) {
  const limit = Math.max(1, Number(data.photoLimit || 50));
  const used = Math.max(0, Number(data.photosUsed || 0));
  const remaining = Math.max(0, Number(
    data.photosRemaining !== undefined ? data.photosRemaining : limit - used
  ));
  return remaining + " left";
}

function closeCodeModal() {
  if (!codeModal) return;
  codeModal.hidden = true;
  switchStatus.textContent = "";
  switchInput.value = "";
}

function openCodeModal() {
  if (!codeModal) return;
  codeModal.hidden = false;
  switchStatus.textContent = "";
  switchInput.value = "";
  requestAnimationFrame(() => switchInput.focus());
}

function modalShow(message, state = "") {
  switchStatus.textContent = message;
  switchStatus.className = "camera-code-switch-status" + (state ? " is-" + state : "");
}

async function refreshSharedFilm() {
  if (!secureGuestEnabled || cameraSession.hidden || document.hidden || guestPollBusy || queuedPhotoCount) return;
  const pollSession=cameraAccess;
  guestPollBusy=true;
  try {
    const result=await checkRememberedSession();
    if (!result?.valid || cameraAccess!==pollSession || queuedPhotoCount) return;

    if (cameraAccess) {
      cameraAccess.cameraOpen=result.cameraOpen === true;
      cameraAccess.photosUsed=Math.max(Number(cameraAccess.photosUsed || 0),Number(result.photosUsed || 0));
      cameraAccess.photosRemaining=Math.max(0,Number(result.photosRemaining || 0));
    }
    document.dispatchEvent(new CustomEvent("wedding:photo-synced",{detail:result}));
    if (!result.cameraOpen) {
      if(cameraMessage)cameraMessage.textContent="Camera access has been closed by the organizer.";
      leaveCameraMode();
      show("Your invitation is still valid, but camera access is closed.");
    }
  } catch(error) {
    if (cameraAccess===pollSession && String(error?.code || "").includes("permission-denied")) {
      cameraMessage.textContent="This camera pass was revoked or expired.";
      leaveCameraMode();
    }
  } finally {
    guestPollBusy=false;
  }
}
function startSharedFilmPolling() {
  if (guestPollTimer) clearInterval(guestPollTimer);
  if (!secureGuestEnabled) return;
  guestPollTimer=setInterval(refreshSharedFilm,15000);
}
function stopSharedFilmPolling() {
  if(guestPollTimer) clearInterval(guestPollTimer);
  guestPollTimer=null;
}

function enterCameraMode(data = {}) {
  sessionEpoch++;
  cameraAccess = {...data, sessionUid:getGuestClient().auth.currentUser?.uid || ""};
  hideInvitationLanding();
  closeCodeModal();
  startSharedFilmPolling();
  gate.hidden = true;
  cameraSession.hidden = false;
  cameraSession.removeAttribute("aria-hidden");
  document.body.classList.add("camera-session-active");
  partyLabel.textContent = data.partyLabel || data.invitation?.partyLabel || "Invitation verified";
  quotaLabel.textContent = quotaText(data);
  cameraSession.dataset.photoLimit = String(Math.max(1, Number(data.photoLimit || 50)));
  cameraSession.dataset.liveUploads = String(driveUploadsActive());
  const fineprint=document.getElementById("camera-fineprint");
  if(fineprint) fineprint.textContent=driveUploadsActive()
    ? "Only confirmed uploads use a frame. Pending photos stay temporarily on this device when recovery storage is available. Reopen the same invitation in the same browser to resume."
    : "Camera access is closed. Ask an organizer to enable this invitation.";
  cameraSession.dataset.photosUsed = String(Math.max(0, Number(data.photosUsed || 0)));
  cameraButton.disabled = !data.cameraOpen;
  cameraButton.setAttribute("aria-disabled", String(!data.cameraOpen));
  document.dispatchEvent(new CustomEvent("wedding:camera-mode", {
    detail: {
      active: true,
      partyLabel: data.partyLabel || data.invitation?.partyLabel || "",
      photoLimit: Math.max(1, Number(data.photoLimit || 50)),
      photosUsed: Math.max(0, Number(data.photosUsed || 0)),
      accessCode: data.accessCode || "",
      filmScope:verifiedFilmScope(cameraAccess),
      photosRemaining: Math.max(0, Number(
        data.photosRemaining !== undefined
          ? data.photosRemaining
          : Math.max(1, Number(data.photoLimit || 50)) - Math.max(0, Number(data.photosUsed || 0))
      ))
    }
  }));
  restorePhotoOutbox();
}

function leaveCameraMode({ focusCode = false } = {}) {
  sessionEpoch++;
  stopSharedFilmPolling();
  cameraAccess=null;
  cameraSession.hidden = true;
  cameraSession.setAttribute("aria-hidden", "true");
  gate.hidden = false;
  document.body.classList.remove("camera-session-active");
  document.dispatchEvent(new CustomEvent("wedding:camera-mode", {
    detail: { active: false }
  }));
  if (focusCode) {
    input.value = "";
    show("Enter another invitation code to switch camera access.");
    requestAnimationFrame(() => input.focus());
  }
}

async function authTools() {
  if (authApi) return authApi;
  authApi = await import("https://www.gstatic.com/firebasejs/13.1.0/firebase-auth.js");
  return authApi;
}

async function prepareGuestAuth() {
  const { auth } = getGuestClient();
  const tools = await authTools();
  await auth.authStateReady();
  await tools.setPersistence(auth, tools.browserLocalPersistence);
  return { auth, tools };
}

async function guestUser({ create = false } = {}) {
  const { auth, tools } = await prepareGuestAuth();
  if (!auth.currentUser && create) await tools.signInAnonymously(auth);
  return auth.currentUser;
}

async function redeem(code) {
  const user = await guestUser({ create: true });
  if (!user || !user.isAnonymous) throw new Error("Guest camera session unavailable.");
  const fn = callGuestFunction(guestAccessConfig.callableName);
  const response = await fn({ code });
  return response.data;
}

async function checkRememberedSession() {
  const user = await guestUser({ create: false });
  if (!user || !user.isAnonymous || !secureGuestEnabled) return null;
  const fn = callGuestFunction("checkGuestSession");
  const response = await fn({});
  return response.data;
}

function updateLandingDate() {
  const current=document.getElementById("wedding-big-day")?.textContent?.trim() || "Date to be confirmed";
  const note=document.getElementById("wedding-big-day-note")?.textContent?.trim() || "Ceremony to be confirmed";
  const configured=document.getElementById("wedding-venue-fact")?.textContent?.trim() || "Venue to be confirmed";
  if(landingDate)landingDate.textContent=current;
  if(landingDateNote)landingDateNote.textContent=note;
  const venue=document.getElementById("guest-invitation-venue");
  if(venue)venue.textContent=configured+(publishedWeddingDetails.venueName&&publishedWeddingDetails.venueTentative?" (tentative)":"");
  const deadline=document.getElementById("guest-invitation-rsvp-deadline");
  if(deadline){const value=publishedWeddingDetails.rsvpDeadline||"";deadline.hidden=!/^20\d{2}-\d{2}-\d{2}$/.test(value);deadline.textContent=deadline.hidden?"":"RSVP by "+new Intl.DateTimeFormat("en-PH",{timeZone:"Asia/Manila",month:"long",day:"numeric",year:"numeric"}).format(new Date(value+"T00:00:00+08:00"))+" (Philippine time)";}
}
function renderGuestGuide() {
  if(!landingGuide || !landingGuideGrid)return;
  const guide=publishedWeddingDetails.guestGuide||{};
  const sections=[
    ["attire","Dress code / attire"],
    ["whatToWear","What to wear"],
    ["whatToBring","What to bring"],
    ["preparation","Things to prepare"],
    ["arrival","Arrival"],
    ["venueInstructions","Venue instructions"],
    ["transportParking","Parking / transport"],
    ["reminders","Important reminders"],
    ["contact","Who to contact"]
  ];
  landingGuideGrid.replaceChildren();
  for(const [key,label] of sections){
    const value=String(guide[key]||"").trim();
    if(!value)continue;
    const card=document.createElement("article");
    const heading=document.createElement("span");
    const copy=document.createElement("p");
    heading.textContent=label;
    copy.textContent=value;
    card.append(heading,copy);
    landingGuideGrid.appendChild(card);
  }
  landingGuide.hidden=!landingGuideGrid.children.length;
}

function renderInvitationDetails(details={}) {
  const seats=Math.max(1,Number(details.invitedSeats||1));
  landingInvitationDetails={...landingInvitationDetails,...details,invitedSeats:seats};
  updateLandingDate();
  if(landingDetailDate)landingDetailDate.textContent=
    document.getElementById("wedding-big-day")?.textContent?.trim() || "Date to be confirmed";
  if(landingDetailCeremony)landingDetailCeremony.textContent=
    String(publishedWeddingDetails.ceremony||"Ceremony to be confirmed");
  if(landingDetailVenue)landingDetailVenue.textContent=
    document.getElementById("wedding-venue-fact")?.textContent?.trim() || "Venue to be confirmed";
  if(landingDetailCity)landingDetailCity.textContent=
    String(publishedWeddingDetails.city||"Location to be confirmed");
  if(landingDetailSeats)landingDetailSeats.textContent=seats+" seat"+(seats===1?"":"s");
  if(landingDetails)landingDetails.hidden=false;
  landingDetailsToggle?.setAttribute("aria-expanded","true");
  if(landingDetailsToggle)landingDetailsToggle.textContent="Hide wedding details";
  renderGuestGuide();
}
landingDetailsToggle?.addEventListener("click",()=>{
  if(!landingDetails)return;
  landingDetails.hidden=!landingDetails.hidden;
  landingDetailsToggle.setAttribute("aria-expanded",String(!landingDetails.hidden));
  landingDetailsToggle.textContent=landingDetails.hidden?"Wedding details":"Hide wedding details";
});
function renderInvitationRsvp(details={}) {
  if(!landingRsvpForm || !landingSeatSelect)return;
  const seats=Math.max(1,Number(details.invitedSeats||1));
  const mode=String(publishedWeddingDetails.rsvpMode||"Both");
  const websiteAllowed=mode!=="Messenger only";
  const messengerAllowed=mode!=="Website only";
  if(landingMessenger)landingMessenger.hidden=!messengerAllowed;
  landingInvitationDetails={
    ...landingInvitationDetails,
    invitedSeats:seats,
    rsvp:String(details.rsvp||"Pending"),
    confirmedSeats:Math.max(0,Number(details.confirmedSeats||0)),
  };
  if(landingSeatCopy)landingSeatCopy.textContent=
    seats+" seat"+(seats===1?" is":"s are")+" reserved for this invitation.";
  landingSeatSelect.innerHTML=Array.from({length:seats},(_,i)=>{
    const value=i+1;
    return '<option value="'+value+'">'+value+'</option>';
  }).join("");
  const current=landingInvitationDetails.rsvp;
  const radio=landingRsvpForm.querySelector('input[name="guest-rsvp"][value="'+current+'"]');
  landingRsvpForm.querySelectorAll('input[name="guest-rsvp"]').forEach(input=>input.checked=false);
  if(radio)radio.checked=true;
  const yes=current==="Yes";
  if(landingSeatWrap)landingSeatWrap.hidden=!yes;
  if(yes)landingSeatSelect.value=String(
    Math.min(seats,Math.max(1,landingInvitationDetails.confirmedSeats||seats))
  );
  if(landingRsvpStatus){
    landingRsvpStatus.textContent=current==="Pending"?"":
      current==="Yes"
        ? "Current RSVP: "+landingSeatSelect.value+" attending."
        : "Current RSVP: "+current+".";
  }
  landingRsvpForm.hidden=!websiteAllowed;
}

landingRsvpForm?.addEventListener("change",event=>{
  if(event.target?.name!=="guest-rsvp")return;
  const yes=event.target.value==="Yes";
  if(landingSeatWrap)landingSeatWrap.hidden=!yes;
});

landingRsvpForm?.addEventListener("submit",async event=>{
  event.preventDefault();
  const code=pendingLinkCode;
  const selected=landingRsvpForm.querySelector('input[name="guest-rsvp"]:checked')?.value;
  if(!CODE_PATTERN.test(code||"") || !selected){
    if(landingRsvpStatus)landingRsvpStatus.textContent="Choose Yes, Maybe, or No.";
    return;
  }
  const maxSeats=Math.max(1,Number(landingInvitationDetails?.invitedSeats||1));
  const attendingSeats=selected==="Yes"?Math.min(maxSeats,Math.max(1,Number(landingSeatSelect?.value||1))):0;
  if(landingRsvpSave)landingRsvpSave.disabled=true;
  if(landingRsvpStatus)landingRsvpStatus.textContent="Saving your RSVP…";
  const token=window.WeddingUI?.begin("Saving RSVP…","Updating your private invitation.",{blocking:true,delay:120});
  try{
    // Redemption creates the private guest session required to submit an RSVP.
    await redeem(code);
    const response=await callGuestFunction("respondToInvitation")({
      rsvp:selected,
      attendingSeats,
    });
    const saved=response.data||{};
    landingInvitationDetails.rsvp=saved.rsvp||selected;
    landingInvitationDetails.confirmedSeats=Number(saved.confirmedSeats||0);
    if(landingRsvpStatus)landingRsvpStatus.textContent=
      selected==="Yes"
        ? "RSVP saved: "+landingInvitationDetails.confirmedSeats+" of "+maxSeats+" attending."
        : "RSVP saved: "+selected+".";
  }catch(error){
    console.error("RSVP save failed",error);
    if(landingRsvpStatus)landingRsvpStatus.textContent=
      "RSVP could not be saved. Please retry from this invitation link.";
  }finally{
    if(landingRsvpSave)landingRsvpSave.disabled=false;
    if(token)window.WeddingUI?.end(token);
  }
});

function showInvitationLanding(code) {
  if (!CODE_PATTERN.test(code) || !invitationLanding) return;
  pendingLinkCode=code;
  if(browserTip)browserTip.hidden=!inAppBrowser();
  if(browserCopyStatus)browserCopyStatus.textContent="";
  input.value=formatted(code);
  landingCode.textContent=formatted(code);
  if(landingDetailsLink){landingDetailsLink.href="./guest-details.html#"+code;landingDetailsLink.hidden=true;}
  if(landingContinue)landingContinue.disabled=true;
  if(landingSeatSummary)landingSeatSummary.textContent="Checking reserved seats…";
  const recipient=document.getElementById("guest-invitation-recipient");
  if(recipient)recipient.textContent="For our invited guests";
  updateLandingDate();
  landingMode.textContent="YOU'RE INVITED";
  landingStatus.textContent="Checking your invitation details securely…";
  landingInvitationDetails=null;
  if(landingRsvpForm)landingRsvpForm.hidden=true;
  if(landingRsvpStatus)landingRsvpStatus.textContent="";
  invitationLanding.hidden=false;
  gate.classList.add("has-invitation");
  // The link itself is a bearer credential. Fetch only the named party and
  // seat count after anonymous auth + App Check; do not show private records.
  guestUser({create:true})
    .then(()=>callGuestFunction("getInvitationDetails")({code}))
    .then(response=>{
      if(pendingLinkCode!==code)return;
      const recipient=document.getElementById("guest-invitation-recipient");
      if(recipient && response.data?.partyLabel)
        recipient.textContent="For: "+response.data.partyLabel;
      const seats=Number(response.data?.invitedSeats||1);
      if(landingSeatSummary)landingSeatSummary.textContent=
        seats+" reserved seat"+(seats===1?"":"s")+" for this invitation.";
      if(landingDetailsLink)landingDetailsLink.hidden=false;
      if(landingContinue)landingContinue.disabled=false;
      landingStatus.textContent="Invitation verified. View the guest details page first, then return here whenever you're ready to use the wedding camera.";
    })
    .catch(error=>{
      if(pendingLinkCode===code){
        if(landingContinue)landingContinue.disabled=false;
        landingStatus.textContent="Invitation details aren't available yet. Try verifying the code or reopen your invitation.";
      }
      console.warn("Could not load invitation details:",error?.code||error);
    });
}
function hideInvitationLanding() {
  if(invitationLanding)invitationLanding.hidden=true;
  if(landingRsvpForm)landingRsvpForm.hidden=true;
  landingInvitationDetails=null;
  gate.classList.remove("has-invitation");
  pendingLinkCode=null;
}
function absorbInvitationUrl() {
  const fragment=window.location.hash;
  if (!fragment.startsWith("#camera/")) return null;
  const code=normalize(fragment.slice("#camera/".length));
  // Remove the bearer code from the visible address once it has been read.
  window.history.replaceState(null,"",window.location.pathname+window.location.search+"#camera");
  if (!CODE_PATTERN.test(code)) {
    show("That invitation link has an invalid camera code.","error");
    return null;
  }
  showInvitationLanding(code);
  return code;
}
landingContinue?.addEventListener("click",async()=>{
  const code=pendingLinkCode;
  if(!CODE_PATTERN.test(code||""))return;
  landingContinue.disabled=true;
  landingStatus.textContent="Verifying your invitation…";
  try {
    const result=await verifyCode(code,{fromLink:true});
    if(result)hideInvitationLanding();
    else landingStatus.textContent=feedback.textContent || "Verification not completed.";
  } finally {
    landingContinue.disabled=false;
  }
});
landingAnotherCode?.addEventListener("click",()=>{
  hideInvitationLanding();
  show("Enter a different camera code below.");
  input.focus();
});
document.addEventListener("wedding:public-details",event=>{
  publishedWeddingDetails=event.detail||{};
  updateLandingDate();
  if(landingInvitationDetails){
    renderInvitationDetails(landingInvitationDetails);
    renderInvitationRsvp(landingInvitationDetails);
  }
});

async function verifyCode(code, { fromLink = false, switching = false } = {}) {
  const report = switching ? modalShow : show;
  const focusTarget = switching ? switchInput : input;

  if (!CODE_PATTERN.test(code)) {
    report("Please enter all eight characters from the invitation.", "error");
    focusTarget?.focus();
    return false;
  }

  if (verificationInProgress) return false;
  verificationInProgress = true;
  sessionEpoch++;
  const switchSubmit = switching ? switchForm?.querySelector('button[type="submit"]') : submit;
  if (switchSubmit) switchSubmit.disabled = true;
  if (!switching) cameraButton.disabled = true;
  const verifyLoader = window.WeddingUI?.begin(
    switching ? "Switching camera pass…" : "Verifying invitation…",
    "Checking secure guest access.",
    { blocking: true, delay: 160 }
  );
  report(
    fromLink ? "Opening your private wedding camera…" :
    switching ? "Switching camera pass…" :
    "Checking your invitation securely…"
  );

  try {
    const verified = await redeem(code);
    if (!verified.cameraOpen) {
      const open = verified.openAt ? new Date(verified.openAt) : null;
      const when = open && !Number.isNaN(open.getTime())
        ? open.toLocaleString([], { dateStyle: "medium", timeStyle: "short" })
        : "the wedding-day access window";
      report(verified.openAt
        ? "Invitation verified. The camera opens at " + when + "."
        : "Invitation verified. The organizer has not opened camera access yet.", "ok");
      return false;
    }
    // Fetch the server-confirmed invitation identity for refresh-safe previews.
    // Redemption remains usable if the extra read fails; no local preview is saved then.
    const identity=await checkRememberedSession().catch(()=>null);
    enterCameraMode({
      ...verified,
      invitationId:identity?.invitationId,
      revision:identity?.revision,
      partyLabel: verified.invitation?.partyLabel,
      photoLimit: verified.photoLimit,
      photosUsed: verified.photosUsed,
      photosRemaining: verified.photosRemaining,
      accessCode: code
    });
    return true;
  } catch (error) {
    const codeName = String(error?.code || "");
    if (codeName.includes("resource-exhausted")) {
      report("Too many code attempts. Please wait a little or ask a coordinator.", "error");
    } else if (codeName.includes("permission-denied")) {
      report("That code is no longer active. Ask for the latest invitation link or try another code.", "error");
    } else if (codeName.includes("unauthenticated")) {
      report("Your camera session could not be created. Please try again.", "error");
    } else {
      report("Code not recognized, or camera verification is temporarily unavailable.", "error");
    }
    return false;
  } finally {
    verificationInProgress = false;
    if (verifyLoader) window.WeddingUI?.end(verifyLoader);
    if (switchSubmit) switchSubmit.disabled = false;
  }
}

async function restoreOnThisDevice() {
  if (!cameraRequested() || sessionRestoring || pendingLinkCode || verificationInProgress || cameraAccess) return;
  sessionRestoring = true;
  const restoreEpoch = sessionEpoch;

  show("Checking whether this phone already has wedding camera access…");
  const restoreLoader = window.WeddingUI?.begin(
    "Restoring camera pass…",
    "Checking the saved invitation session on this device.",
    { blocking: true, delay: 180 }
  );
  try {
    const session = await checkRememberedSession();
    if (restoreEpoch !== sessionEpoch || pendingLinkCode || verificationInProgress || !cameraRequested()) return;
    if (!session?.valid) {
      show("Enter your invitation code to open the wedding camera.");
      return;
    }

    if (session.cameraOpen) {
      enterCameraMode(session);
    } else {
      const open = session.openAt ? new Date(session.openAt) : null;
      const when = open && !Number.isNaN(open.getTime())
        ? open.toLocaleString([], { dateStyle: "medium", timeStyle: "short" })
        : "the wedding-day access window";
      show(session.openAt
        ? "This phone remembers your invitation. The camera opens at " + when + "."
        : "This phone remembers your invitation. Camera access is currently closed.", "ok");
    }
  } catch (error) {
    if (restoreEpoch !== sessionEpoch || pendingLinkCode || verificationInProgress || !cameraRequested()) return;
    const denied = String(error?.code || "").includes("permission-denied");
    if (denied) {
      // An expired invitation is not an invalid Firebase identity.
      // Keep the anonymous user so redeeming the original link can repair access.
      show("Your saved camera access expired or was replaced. Enter the latest invitation code.", "error");
    } else {
      show("We couldn't restore the saved camera session. You can enter the invitation code again.", "error");
    }
  } finally {
    if (restoreLoader) window.WeddingUI?.end(restoreLoader);
    sessionRestoring = false;
  }
}

input.addEventListener("input", () => {
  const clean = normalize(input.value);
  input.value = formatted(clean);
  try {
    input.setSelectionRange(input.value.length, input.value.length);
  } catch {}
  if (feedback.classList.contains("is-error")) show("");
});

form.addEventListener("submit", event => {
  event.preventDefault();
  verifyCode(normalize(input.value));
});

changeCodeButton.addEventListener("click", openCodeModal);
codeModalClose?.addEventListener("click", closeCodeModal);
codeModal?.addEventListener("click", event => {
  if (event.target === codeModal) closeCodeModal();
});

switchInput?.addEventListener("input", () => {
  const clean = normalize(switchInput.value);
  switchInput.value = formatted(clean);
  try { switchInput.setSelectionRange(switchInput.value.length, switchInput.value.length); } catch {}
  if (switchStatus.classList.contains("is-error")) modalShow("");
});

switchForm?.addEventListener("submit", async event => {
  event.preventDefault();
  const code = normalize(switchInput.value);
  await verifyCode(code, { switching: true });
});

document.addEventListener("wedding:camera-exit-request", () => {
  closeCodeModal();
  if (!cameraSession.hidden) leaveCameraMode();
});

document.addEventListener("visibilitychange",()=>{
  if(!document.hidden){refreshSharedFilm();restorePhotoOutbox();}
});
window.addEventListener("focus",()=>{refreshSharedFilm();restorePhotoOutbox();});
window.addEventListener("online",restorePhotoOutbox);
window.addEventListener("beforeunload",event=>{
  if(!queuedPhotoCount)return;
  event.preventDefault();
  event.returnValue="";
});
document.addEventListener("wedding:photo-captured", event => {
  if (driveUploadsActive()) queueCapturedPhoto(event.detail).catch(() => {});
  else document.dispatchEvent(new CustomEvent("wedding:photo-upload-failed",{
    detail:{localSequence:event.detail?.localSequence||0,captureId:event.detail?.captureId,filmScope:event.detail?.filmScope,message:"Camera access is unavailable. Photo not confirmed."}
  }));
});

window.addEventListener("hashchange", () => {
  const code = absorbInvitationUrl();
  if (code) return;
  if (cameraRequested() && cameraSession.hidden) restoreOnThisDevice();
});

document.addEventListener("wedding:view-change", event => {
  if (event.detail?.view === "camera" && cameraSession.hidden) restoreOnThisDevice();
});

async function initializeGuestCameraAccess() {
  if (!cameraRequested()) return;
  pendingLinkCode = absorbInvitationUrl();

  try {
    const { auth, tools } = await prepareGuestAuth();
    tools.onAuthStateChanged(auth, () => {
      if (!pendingLinkCode) restoreOnThisDevice();
    });
  } catch {
    show("This browser could not initialize secure camera access. Please try another browser.", "error");
    return;
  }

  if (pendingLinkCode) {
    landingStatus.textContent="Your invitation is ready. Tap Open your wedding camera to continue.";
  }
}

leaveCameraMode();
initializeGuestCameraAccess();
