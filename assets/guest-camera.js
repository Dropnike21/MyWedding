import { guestAccessConfig } from "./guest-config.js?v=20261119-guestdetails1";
import { getGuestClient, callGuestFunction } from "./firebase-services.js?v=20261119-guestdetails1";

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
const landingDetailsLink=document.getElementById("guest-invitation-details-link");
const landingSeatSummary=document.getElementById("guest-invitation-seat-summary");
const welcomeRsvp=document.getElementById("guest-welcome-rsvp");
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
let guestPollTimer = null;
let guestPollBusy = false;
let landingInvitationDetails = null;
let publishedWeddingDetails = window.WEDDING_PUBLIC_DETAILS || {};
const cameraRequested = () => location.hash === "#camera" || location.hash.startsWith("#camera/");
const secureGuestEnabled = guestAccessConfig.enabled;

// Recognize known social-app webviews. Do not guess from touch support,
// Safari's missing tokens, or the device OS alone.
function isInAppBrowser(agent = navigator.userAgent) {
  return /FBAN|FBAV|FB_IAB|FB4A|Messenger|Instagram/i.test(String(agent || ""));
}
const browserHandoffRequired = isInAppBrowser();
const handoffDialog = document.getElementById("camera-browser-dialog");
const handoffCopy = document.getElementById("camera-browser-copy");
const handoffClose = document.getElementById("camera-browser-close");
const handoffStatus = document.getElementById("camera-browser-status");
const handoffManual = document.getElementById("camera-browser-manual");
const handoffInput = document.getElementById("camera-browser-link");
let handoffCode = "";
let handoffReturnFocus = null;
function invitationHandoffUrl(code, current = window.location.href) {
  const url = new URL(current);
  url.search = "?camera=1";
  url.hash = CODE_PATTERN.test(code || "") ? "camera/" + code : "camera";
  return url.href;
}
function showBrowserHandoff(code = "") {
  if (!browserHandoffRequired) return false;
  handoffCode = CODE_PATTERN.test(code) ? code : "";
  if(handoffCode)window.WeddingInvitationReturn?.candidate(handoffCode);
  // Keep the private code in the current fragment for the native app menu.
  // This also supports guests who entered their code manually.
  history.replaceState(null,"",invitationHandoffUrl(handoffCode));
  if (!handoffDialog) {
    show("Open this invitation in Chrome or Safari to use the wedding camera.");
    return true;
  }
  if (handoffStatus) handoffStatus.textContent = handoffCode ? "" :
    "Open your original invitation link if you need your code.";
  if (handoffManual) handoffManual.hidden = true;
  if (handoffInput) handoffInput.value = "";
  if (!handoffDialog.open) {
    handoffReturnFocus = document.activeElement;
    handoffDialog.showModal();
  }
  return true;
}
function closeBrowserHandoff() {
  if (handoffDialog?.open) handoffDialog.close();
}
handoffDialog?.addEventListener("close", () => {
  if (handoffInput) handoffInput.value = "";
  if (handoffManual) handoffManual.hidden = true;
  handoffReturnFocus?.focus?.();
  handoffReturnFocus = null;
});
handoffClose?.addEventListener("click",()=>{
  if(window.WeddingInvitationReturn)window.WeddingInvitationReturn.open();
  else closeBrowserHandoff();
});
handoffCopy?.addEventListener("click",async()=>{
  const link = invitationHandoffUrl(handoffCode);
  try {
    await navigator.clipboard.writeText(link);
    if (handoffStatus) handoffStatus.textContent = "Link copied! Open Chrome or Safari and paste it.";
  } catch {
    // Clipboard APIs may be disabled in embedded browsers. Show the private
    // link only after an explicit copy request so the guest can long-press it.
    if (handoffManual) handoffManual.hidden = false;
    if (handoffInput) {handoffInput.value=link;handoffInput.focus();handoffInput.select();}
    if (handoffStatus) handoffStatus.textContent = "Press and hold the link, then tap Copy.";
  }
});

function driveUploadsActive() {
  return Boolean(
    !browserHandoffRequired && secureGuestEnabled && guestAccessConfig.driveUploadsEnabled &&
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
  if (code.includes("unauthenticated")) return "Camera access expired. Reopen your invitation. Photo not saved.";
  if (code.includes("permission-denied") && stage==="finalization") return "We couldn't confirm this photo. It hasn't used your photo allowance.";
  if (code.includes("permission-denied")) return "Reopen your invitation to use the camera. Photo not saved.";
  if (code.includes("resource-exhausted")) return "Photo could not be saved. Check your remaining photos.";
  return "Photo not saved. Check your connection and try again.";
}

async function uploadCapturedPhoto(detail, session) {
  if (!driveUploadsActive() || !session || cameraAccess !== session) {
    document.dispatchEvent(new CustomEvent("wedding:photo-upload-failed", {
      detail: {localSequence:detail?.localSequence||0,filmScope:detail?.filmScope,message:"Camera session changed. Photo not confirmed. Reopen your invitation."}
    }));
    return null;
  }

  // The film thumbnail itself displays progress. No page-level saving overlay.
  const progress = (value,stage) => {
    if(cameraAccess!==session)return;
    document.dispatchEvent(new CustomEvent("wedding:photo-progress",{
      detail:{localSequence:detail.localSequence,filmScope:detail.filmScope,progress:value,stage}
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
      rawBytes: detail.rawBlob.size,
      watermarkedBytes: detail.blob.size,
      orientation: detail.orientation || "portrait",
      effect: detail.filter || "natural",
      camera: detail.facingMode === "user" ? "front" : "back",
      clientCapturedAt: new Date().toISOString(),
    }, expectedUid);
    uploadId = begin.uploadId;

    stage = "raw";
    progress(25,"raw");
    const raw = await uploadWithReceipt(begin.raw.uploadUrl, detail.rawBlob, uploadId, "raw", expectedUid);
    rawFileId = raw.id;

    stage = "watermarked";
    progress(55,"watermarked");
    const watermarked = await uploadWithReceipt(begin.watermarked.uploadUrl, detail.blob, uploadId, "watermarked", expectedUid);
    watermarkedFileId = watermarked.id;

    stage = "finalization";
    progress(85,"finalization");
    const finalized = await callUploadFunction(guestAccessConfig.finalizePhotoUploadCallable, {
      uploadId,
      rawFileId,
      watermarkedFileId,
    }, expectedUid);

    if (!finalized?.ok || !finalized.rawFileId || !finalized.watermarkedFileId) throw new Error("Photo confirmation unavailable.");
    if (cameraAccess !== session) return finalized;
    if (cameraAccess) {
      cameraAccess.photosUsed = Number(finalized.photosUsed || cameraAccess.photosUsed || 0);
      cameraAccess.photosRemaining = Number(finalized.photosRemaining ?? cameraAccess.photosRemaining ?? 0);
    }
    if (cameraMessage) {
      cameraMessage.textContent =
        "Photo saved · " + finalized.photosRemaining + " photos left";
    }
    document.dispatchEvent(new CustomEvent("wedding:photo-uploaded", {
      detail:{...finalized,localSequence:detail.localSequence,filmScope:detail.filmScope}
    }));
    return finalized;
  } catch (error) {
    console.warn("Wedding photo upload failed", stage, error?.code || error?.name || "unknown");
    const message = photoFailureMessage(stage, error);
    if (uploadId && !(rawFileId && watermarkedFileId)) {
      callUploadFunction(guestAccessConfig.cancelPhotoUploadCallable, {
        uploadId,
        rawFileId,
        watermarkedFileId,
      }, expectedUid).catch(cancelError => console.warn("Upload cleanup failed", cancelError?.code || "unknown"));
    }
    if (cameraAccess === session) {
      if (cameraMessage) cameraMessage.textContent = message;
      document.dispatchEvent(new CustomEvent("wedding:photo-upload-failed", {
        detail: { localSequence: detail?.localSequence || 0, filmScope:detail?.filmScope, message, stage }
      }));
    }
    throw error;
  }
}

function queueCapturedPhoto(detail) {
  const session = cameraAccess;
  queuedPhotoCount++;
  photoUploadQueue = photoUploadQueue
    .catch(() => {})
    .then(() => uploadCapturedPhoto(detail, session))
    .finally(()=>{queuedPhotoCount=Math.max(0,queuedPhotoCount-1);if(!queuedPhotoCount){const note=document.getElementById("camera-invitation-return-status");if(note)note.textContent="";}});
  return photoUploadQueue;
}

document.addEventListener("wedding:invitation-return-request",event=>{
  if(!queuedPhotoCount&&!verificationInProgress)return;
  event.preventDefault();
  const note=document.getElementById("camera-invitation-return-status");
  const message=queuedPhotoCount?"Please wait until your photos finish saving.":"Please wait until invitation verification finishes.";
  if(note)note.textContent=message;
  if(!cameraSession.hidden&&cameraMessage)cameraMessage.textContent=message;
  else show(message);
});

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
  if (showBrowserHandoff(data.accessCode || pendingLinkCode || normalize(input.value))) return;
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
    ? "Keep this page open until your photos are saved. Dark = saving · × = not saved."
    : "The camera is closed. Please ask the couple for help.";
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
      filmScope: data.invitationId && data.revision!==undefined && cameraAccess.sessionUid
        ? [cameraAccess.sessionUid,data.invitationId,data.revision].join(":") : "",
      photosRemaining: Math.max(0, Number(
        data.photosRemaining !== undefined
          ? data.photosRemaining
          : Math.max(1, Number(data.photoLimit || 50)) - Math.max(0, Number(data.photosUsed || 0))
      ))
    }
  }));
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
  const token=window.WeddingUI?.begin("Saving RSVP…","Updating your private invitation.",{blocking:false,delay:300});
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
  window.WeddingInvitationReturn?.candidate(code);
  input.value=formatted(code);
  landingCode.textContent=formatted(code);
  if(landingDetailsLink){landingDetailsLink.href="./guest-details.html#"+code;landingDetailsLink.hidden=true;}
  if(landingContinue)landingContinue.disabled=true;
  if(landingSeatSummary)landingSeatSummary.textContent="Checking your reserved seats…";
  if(welcomeRsvp){welcomeRsvp.hidden=true;welcomeRsvp.textContent="";}
  const recipient=document.getElementById("guest-invitation-recipient");
  if(recipient)recipient.textContent="Welcome, dear guest";
  updateLandingDate();
  landingMode.textContent="YOU'RE INVITED";
  landingStatus.textContent="Checking your invitation…";
  landingInvitationDetails=null;
  if(landingRsvpForm)landingRsvpForm.hidden=true;
  if(landingRsvpStatus)landingRsvpStatus.textContent="";
  invitationLanding.hidden=false;
  gate.classList.add("has-invitation");
  if (browserHandoffRequired) showBrowserHandoff(code);
  // The link itself is a bearer credential. Fetch only the named party and
  // seat count after anonymous auth + App Check; do not show private records.
  guestUser({create:true})
    .then(()=>callGuestFunction("getInvitationDetails")({code}))
    .then(response=>{
      if(pendingLinkCode!==code)return;
      window.WeddingInvitationReturn?.remember(code);
      const recipient=document.getElementById("guest-invitation-recipient");
      if(recipient && response.data?.partyLabel)
        recipient.textContent="For "+response.data.partyLabel;
      const seats=Number(response.data?.invitedSeats||1);
      if(landingSeatSummary)landingSeatSummary.textContent=
        seats+" reserved seat"+(seats===1?"":"s");
      if(welcomeRsvp){
        const rsvp=response.data?.rsvp;
        const confirmed=Number(response.data?.confirmedSeats||0);
        welcomeRsvp.textContent=rsvp==="Yes"?"RSVP: "+confirmed+" attending":
          rsvp==="No"?"RSVP: Unable to attend":rsvp==="Maybe"?"RSVP: Maybe":"RSVP: Awaiting your reply";
        welcomeRsvp.hidden=false;
      }
      if(landingDetailsLink)landingDetailsLink.hidden=false;
      if(landingContinue)landingContinue.disabled=false;
      landingStatus.textContent="";
    })
    .catch(error=>{
      if(pendingLinkCode===code){
        if(landingContinue)landingContinue.disabled=false;
        if(landingSeatSummary)landingSeatSummary.textContent="Reserved seats unavailable";
        landingStatus.textContent="We couldn't load your invitation. Reopen your link or try again.";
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
  // Normal browsers retain the existing behavior of removing the code.
  // In a detected in-app browser, preserve its original fragment for the
  // app's native Open in browser menu, which uses the current page URL.
  if (!browserHandoffRequired || !CODE_PATTERN.test(code))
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
  if(showBrowserHandoff(code))return;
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
  if(browserHandoffRequired)history.replaceState(null,"",location.pathname+location.search+"#camera");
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

  if (showBrowserHandoff(code)) {
    report("Open your invitation in Chrome or Safari to use the wedding camera.");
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
    { blocking: false, delay: 300 }
  );
  report(
    fromLink ? "Opening your private wedding camera…" :
    switching ? "Switching camera pass…" :
    "Checking your invitation securely…"
  );

  try {
    const verified = await redeem(code);
    window.WeddingInvitationReturn?.remember(code);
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
    if(!queuedPhotoCount){const note=document.getElementById("camera-invitation-return-status");if(note)note.textContent="";}
  }
}

async function restoreOnThisDevice() {
  if (!cameraRequested() || sessionRestoring || pendingLinkCode || verificationInProgress || cameraAccess) return;
  if(browserHandoffRequired){
    show("Open this invitation in Chrome or Safari to use the wedding camera.");
    return;
  }
  sessionRestoring = true;
  const restoreEpoch = sessionEpoch;

  show("Checking your invitation…");
  const restoreLoader = window.WeddingUI?.begin(
    "Restoring camera pass…",
    "Checking the saved invitation session on this device.",
    { blocking: false, delay: 300 }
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
  if(!document.hidden)refreshSharedFilm();
});
window.addEventListener("focus",refreshSharedFilm);
document.addEventListener("wedding:photo-captured", event => {
  if (driveUploadsActive()) queueCapturedPhoto(event.detail).catch(() => {});
  else document.dispatchEvent(new CustomEvent("wedding:photo-upload-failed",{
    detail:{localSequence:event.detail?.localSequence||0,filmScope:event.detail?.filmScope,message:"Camera access is unavailable. Photo not confirmed."}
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

  // The landing lookup controls the status text; do not overwrite a
  // successful lookup or an error with a second loading message.
}

leaveCameraMode();
initializeGuestCameraAccess();
