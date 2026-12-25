"use strict";

/**
 * MyWedding production invitation service.
 *
 * A guest uses a short bearer code. Firestore stores an HMAC digest for
 * verification plus an encrypted owner-only recovery copy, never plaintext.
 * Regeneration atomically removes the old code index and increments a
 * revision. Every camera request must recheck that revision on the server.
 */
const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { defineSecret } = require("firebase-functions/params");
const { initializeApp, getApps } = require("firebase-admin/app");
const { getFirestore, FieldValue, Timestamp } = require("firebase-admin/firestore");
const { createHmac, createHash, createCipheriv, createDecipheriv, randomBytes } = require("node:crypto");
const { google } = require("googleapis");

if (!getApps().length) initializeApp();
const db = getFirestore();
const CODE_SECRET = defineSecret("INVITATION_CODE_HMAC_KEY");
const DRIVE_OAUTH_SECRET = defineSecret("GOOGLE_DRIVE_OAUTH");
const DRIVE_PARENT_FOLDER_ID = "1ynfDsAZjs4Nf-_NQOYR8k8T_UbVtkvYj";
const DRIVE_RAW_FOLDER_ID = "1zug2sW_wvAooJH84gjHu2zqxUUVk2XtN";
const DRIVE_WATERMARKED_FOLDER_ID = "1ExaPGWwiyOSxp8KI0XMgH78opWH6vmH5";
const PHOTO_LOG_SPREADSHEET_ID = "1UJaF7Cquad43ppfuO1zMJcRBZOtnmZQItbFQoxFng5c";
const REGION = "asia-southeast1";
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const CODE_PATTERN = /^[A-HJ-NP-Z2-9]{8}$/;
const RATE_WINDOW_MS = 10 * 60 * 1000;
const MAX_UID_ATTEMPTS = 8;
const MAX_IP_ATTEMPTS = 400; // Shared venue Wi-Fi: many guests may use one public IP.
const DEFAULT_OWNER_EMAILS = new Set([
  "babaynike2013@gmail.com",
  "josephsixson@mcstayuman.edu.ph",
  "nungaygela@gmail.com",
]);

function hash(value) {
  return createHmac("sha256", CODE_SECRET.value()).update(String(value)).digest("hex");
}
function codeVaultKey() {
  return createHash("sha256").update("owner-invitation-vault:"+CODE_SECRET.value()).digest();
}
function encryptCode(code) {
  const iv=randomBytes(12);
  const cipher=createCipheriv("aes-256-gcm",codeVaultKey(),iv);
  const encrypted=Buffer.concat([cipher.update(String(code),"utf8"),cipher.final()]);
  const tag=cipher.getAuthTag();
  return [iv,tag,encrypted].map(value=>value.toString("base64")).join(".");
}
function decryptCode(vault) {
  if(!vault)return "";
  try{
    const [iv64,tag64,data64]=String(vault).split(".");
    if(!iv64||!tag64||!data64)return "";
    const decipher=createDecipheriv("aes-256-gcm",codeVaultKey(),Buffer.from(iv64,"base64"));
    decipher.setAuthTag(Buffer.from(tag64,"base64"));
    const code=Buffer.concat([
      decipher.update(Buffer.from(data64,"base64")),decipher.final()
    ]).toString("utf8");
    return CODE_PATTERN.test(code)?code:"";
  }catch(error){
    console.warn("Could not decrypt invitation code for owner view:",error?.message);
    return "";
  }
}
function generateCode() {
  return Array.from(randomBytes(8), byte => ALPHABET[byte & 31]).join("");
}
function normalizeCode(value) {
  return String(value || "").toUpperCase().replace(/[\s-]/g, "");
}
function idField(value, name = "record") {
  const id = String(value || "").trim();
  if (!/^[A-Za-z0-9_-]{10,100}$/.test(id))
    throw new HttpsError("invalid-argument", "Choose a valid " + name + ".");
  return id;
}
function requireUser(request) {
  if (!request.auth || !request.auth.uid)
    throw new HttpsError("unauthenticated", "A session is required.");
}
function requireGuest(request) {
  requireUser(request);
  if (request.auth.token.firebase?.sign_in_provider !== "anonymous")
    throw new HttpsError("permission-denied", "A guest camera session is required.");
}
function requireAdmin(request) {
  requireUser(request);
  const provider = request.auth.token.firebase?.sign_in_provider;
  const email = String(request.auth.token.email || "").toLowerCase();
  const verifiedOwner =
    request.auth.token.email_verified === true &&
    DEFAULT_OWNER_EMAILS.has(email);
  if (
    provider === "anonymous" ||
    (request.auth.token.admin !== true && !verifiedOwner)
  ) {
    throw new HttpsError("permission-denied", "Organizer access is required.");
  }
}
function textField(value, field, max = 120) {
  const result = String(value || "").trim();
  if (!result || result.length > max)
    throw new HttpsError("invalid-argument", field + " is required (max " + max + " characters).");
  return result;
}
function optionalText(value, max = 500) {
  return String(value || "").trim().slice(0, max);
}
function enumField(value, valid, label, fallback) {
  const candidate = String(value || fallback || "");
  if (!valid.includes(candidate))
    throw new HttpsError("invalid-argument", "Choose a valid " + label + ".");
  return candidate;
}
function seatsField(value) {
  const count = Number(value);
  if (!Number.isInteger(count) || count < 1 || count > 30)
    throw new HttpsError("invalid-argument", "Enter between 1 and 30 invited seats.");
  return count;
}
function registrationFields(data) {
  return {
    partyLabel: textField(data.partyLabel, "Guest or family name"),
    side: enumField(data.side, ["Angela", "Joseph", "Shared"], "side", "Shared"),
    invitedSeats: seatsField(data.invitedSeats ?? 1),
    rsvp: enumField(data.rsvp, ["Pending", "Yes", "No", "Maybe"], "RSVP", "Pending"),
    notes: optionalText(data.notes),
  };
}
function publicInvitation(snapshot) {
  const v = snapshot.data();
  return {
    id: snapshot.id,
    partyLabel: v.partyLabel,
    side: v.side || "Shared",
    invitedSeats: v.invitedSeats || 1,
    rsvp: v.rsvp || "Pending",
    confirmedSeats: Number(v.confirmedSeats || 0),
    photoLimit: Number(v.photoLimit || 50),
    photosUsed: Number(v.photosUsed || 0),
    cameraAccessEnabled: v.cameraAccessEnabled === true,
    sourceGuestId: v.sourceGuestId || "",
    notes: v.notes || "",
    status: v.status,
    revision: Number(v.revision || 1),
    hasActiveCode: v.status === "active" && Boolean(v.codeDigest),
    createdAt: v.createdAt?.toDate?.().toISOString() || null,
    updatedAt: v.updatedAt?.toDate?.().toISOString() || null,
  };
}
async function recordAttempt(request) {
  const now = Date.now();
  const keys = ["uid_" + hash(request.auth.uid)];
  const ip = request.rawRequest?.ip;
  if (ip) keys.push("ip_" + hash(ip));
  const refs = keys.map(key => db.collection("invitationAttemptLimits").doc(key));

  await db.runTransaction(async tx => {
    const snaps = await Promise.all(refs.map(ref => tx.get(ref)));
    const updates = snaps.map((snap, i) => {
      const data = snap.exists ? snap.data() : {};
      const start = Number(data.windowStartedAt || 0);
      const inWindow = now >= start && now - start < RATE_WINDOW_MS;
      const used = inWindow ? Number(data.count || 0) : 0;
      if (used >= (i === 0 ? MAX_UID_ATTEMPTS : MAX_IP_ATTEMPTS))
        throw new HttpsError("resource-exhausted", "Too many attempts. Please try later.");
      return {
        windowStartedAt: inWindow ? start : now,
        count: used + 1,
        updatedAt: FieldValue.serverTimestamp(),
        expireAt: Timestamp.fromMillis(now + 24 * 60 * 60 * 1000),
      };
    });
    updates.forEach((value, i) => tx.set(refs[i], value));
  });
}
// Owners can explicitly enable a particular invitation without changing
// the wedding-day schedule. This never opens another invitation's camera.
async function cameraWindow(manualEnabled) {
  if (manualEnabled) return {cameraOpen:true,openAt:null,closeAt:null};
  const schedule=await db.doc("weddingSettings/camera").get();
  const start=schedule.get("openAt"),end=schedule.get("closeAt");
  if (!start?.toMillis || !end?.toMillis || start.toMillis()>=end.toMillis())
    return {cameraOpen:false,openAt:null,closeAt:null};
  const now=Date.now();
  return {
    cameraOpen:now>=start.toMillis() && now<end.toMillis(),
    openAt:start.toDate().toISOString(),
    closeAt:end.toDate().toISOString(),
  };
}

function configuration(options = {}, withSecret = true) {
  return {
    region: REGION,
    // Firebase Auth/session checks remain enforced in each callable handler.
    // App Check is temporarily non-blocking because invalid web attestations
    // were preventing legitimate owner and guest calls with HTTP 401.
    // Re-enable after the production GitHub Pages domain is verified in App Check.
    enforceAppCheck: false,
    maxInstances: 6,
    timeoutSeconds: 30,
    ...(withSecret ? { secrets: [CODE_SECRET] } : {}),
    ...options,
  };
}

function driveConfiguration(options = {}) {
  return configuration({
    timeoutSeconds: 60,
    maxInstances: 10,
    secrets: [DRIVE_OAUTH_SECRET],
    ...options,
  }, false);
}

function driveOAuthClient() {
  let config;
  try {
    config = JSON.parse(DRIVE_OAUTH_SECRET.value());
    if(typeof config==="string" && config.trim().startsWith("{"))
      config=JSON.parse(config);
  } catch {
    throw new HttpsError(
      "failed-precondition",
      "Google Drive OAuth is not configured. Set GOOGLE_DRIVE_OAUTH to valid JSON."
    );
  }
  const nested=(config && (config.web || config.installed)) || {};
  const clientId=config?.clientId || config?.client_id || nested.clientId || nested.client_id;
  const clientSecret=config?.clientSecret || config?.client_secret ||
    nested.clientSecret || nested.client_secret;
  const refreshToken=config?.refreshToken || config?.refresh_token ||
    nested.refreshToken || nested.refresh_token;
  if (!clientId || !clientSecret || !refreshToken) {
    const missing=[
      !clientId?"clientId/client_id":"",
      !clientSecret?"clientSecret/client_secret":"",
      !refreshToken?"refreshToken/refresh_token":""
    ].filter(Boolean).join(", ");
    throw new HttpsError(
      "failed-precondition",
      "Google Drive OAuth is incomplete. Missing: "+missing+"."
    );
  }
  const auth = new google.auth.OAuth2(clientId, clientSecret);
  auth.setCredentials({ refresh_token: refreshToken });
  return auth;
}

function driveServices() {
  const auth = driveOAuthClient();
  return {
    auth,
    drive: google.drive({ version: "v3", auth }),
    sheets: google.sheets({ version: "v4", auth }),
  };
}

function positiveInt(value, label, max = 20 * 1024 * 1024) {
  const number = Number(value);
  if (!Number.isInteger(number) || number < 1 || number > max)
    throw new HttpsError("invalid-argument", "Choose a valid " + label + ".");
  return number;
}

function captureMeta(data = {}) {
  return {
    orientation: enumField(data.orientation, ["portrait","landscape"], "orientation", "portrait"),
    effect: optionalText(data.effect || "natural", 40) || "natural",
    camera: enumField(data.camera, ["front","back"], "camera", "back"),
    clientCapturedAt: optionalText(data.clientCapturedAt, 50),
  };
}

async function oauthAccessToken(auth) {
  const tokenResult = await auth.getAccessToken();
  const token = typeof tokenResult === "string" ? tokenResult : tokenResult?.token;
  if (!token) throw new HttpsError("internal", "Google Drive authorization could not be refreshed.");
  return token;
}

async function createResumableDriveUpload(auth, {
  folderId, fileName, bytes, uploadId, invitationId, sessionUid, variant
}) {
  const token = await oauthAccessToken(auth);
  const fields = encodeURIComponent("id,name,size,parents,appProperties,webViewLink,mimeType,trashed");
  const response = await fetch(
    "https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=" + fields,
    {
      method: "POST",
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json; charset=UTF-8",
        // The resumable session is created server-side but used by the wedding site.
        Origin: "https://dropnike21.github.io",
        "X-Upload-Content-Type": "image/jpeg",
        "X-Upload-Content-Length": String(bytes),
      },
      body: JSON.stringify({
        name: fileName,
        parents: [folderId],
        mimeType: "image/jpeg",
        appProperties: {
          wedding: "Angela-Joseph-2027",
          uploadId,
          invitationId,
          sessionUid,
          variant,
        },
      }),
    }
  );
  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    console.error("Drive resumable initiation failed", response.status, detail);
    throw new HttpsError("internal", "Could not prepare Google Drive upload.");
  }
  const uploadUrl = response.headers.get("location");
  if (!uploadUrl) throw new HttpsError("internal", "Google Drive did not return an upload session.");
  return uploadUrl;
}

async function verifiedDriveFile(auth, fileId, expected) {
  // Use the same direct Drive REST metadata request as the operator diagnostic.
  // Explicit fields and JSON parsing avoid client-library response ambiguity.
  const token = await oauthAccessToken(auth);
  const fields = "id,name,size,parents,appProperties,webViewLink,mimeType,trashed";
  const url = "https://www.googleapis.com/drive/v3/files/" +
    encodeURIComponent(fileId) + "?fields=" + encodeURIComponent(fields);
  for (let attempt = 0; attempt < 3; attempt++) {
    const response = await fetch(url, {
      headers: {Authorization: "Bearer " + token, Accept: "application/json"},
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) {
      console.warn("Drive metadata request rejected", {variant:expected.variant,status:response.status});
      if (attempt < 2 && (response.status === 404 || response.status === 429 || response.status >= 500)) {
        await new Promise(resolve => setTimeout(resolve, 500 * (attempt + 1)));
        continue;
      }
      throw new HttpsError("unavailable", "Drive metadata could not be read.");
    }
    const file = await response.json();
    const props = file.appProperties || {};
    const checks = {
      fileId: file.id === fileId,
      notTrashed: file.trashed === false,
      jpeg: file.mimeType === "image/jpeg",
      parent: Array.isArray(file.parents) && file.parents.includes(expected.folderId),
      uploadId: props.uploadId === expected.uploadId,
      invitationId: props.invitationId === expected.invitationId,
      sessionUid: props.sessionUid === expected.sessionUid,
      variant: props.variant === expected.variant,
      bytes: expected.bytes === undefined || Number(file.size) === Number(expected.bytes),
    };
    const failed = Object.keys(checks).filter(key => !checks[key]);
    if (!failed.length) return file;
    // The direct metadata response can disagree with Drive's folder index.
    // Only when every other check passed, independently prove membership
    // using a server-side query scoped to the exact expected folder and
    // private upload properties. Never trust a browser-supplied folder.
    if (failed.length === 1 && failed[0] === "parent") {
      const q = "trashed = false and '" + expected.folderId +
        "' in parents and appProperties has { key='uploadId' and value='" +
        expected.uploadId + "' } and appProperties has { key='variant' and value='" +
        expected.variant + "' }";
      const queryUrl = "https://www.googleapis.com/drive/v3/files?spaces=drive&pageSize=10&fields=" +
        encodeURIComponent("nextPageToken,files(id)") + "&q=" + encodeURIComponent(q);
      const membership = await fetch(queryUrl,{
        headers:{Authorization:"Bearer "+token,Accept:"application/json"},
        signal:AbortSignal.timeout(8000),
      });
      if(membership.ok){
        const listed=await membership.json();
        if(!listed.nextPageToken && Array.isArray(listed.files) &&
           listed.files.length===1 && listed.files[0].id===fileId){
          console.info("Drive photo verified by folder membership query",{variant:expected.variant});
          return file;
        }
        console.warn("Drive folder membership not confirmed",{
          variant:expected.variant,matchCount:Array.isArray(listed.files)?listed.files.length:0,
          paginated:Boolean(listed.nextPageToken),
        });
      }else{
        console.warn("Drive folder membership request rejected",{variant:expected.variant,status:membership.status});
      }
    }
    // Log only the names of failed checks, never credentials, IDs or metadata values.
    console.warn("Drive photo verification mismatch", {
      variant:expected.variant,attempt:attempt+1,failed,
    });
    if (attempt < 2) await new Promise(resolve => setTimeout(resolve, 500 * (attempt + 1)));
  }
  throw new HttpsError("permission-denied", "Uploaded file verification failed.");
}

async function safeDeleteDriveFile(drive, fileId) {
  if (!fileId) return;
  try { await drive.files.delete({ fileId }); }
  catch (error) { console.warn("Could not clean up Drive file", fileId, error?.message); }
}

async function appendPhotoLog(sheets, row) {
  await sheets.spreadsheets.values.append({
    spreadsheetId: PHOTO_LOG_SPREADSHEET_ID,
    range: "'Photo Log'!A:S",
    valueInputOption: "RAW",
    insertDataOption: "INSERT_ROWS",
    requestBody: { values: [row] },
  });
}

function isDuplicate(error) {
  return error.code === 6 || error.code === "already-exists";
}
function oneTimeCodeResponse(id, code, revision) {
  return {
    invitationId: id,
    code,
    formattedCode: code.slice(0, 4) + "-" + code.slice(4),
    revision,
  };
}

/**
 * Issue an invitation. The bearer code is HMAC-indexed for verification and
 * encrypted for owner-only recovery. A retry handles the extraordinarily
 * unlikely random-code collision.
 */
exports.createInvitation = onCall(configuration(), async request => {
  requireAdmin(request);
  const values = registrationFields(request.data || {});
  const guestId=optionalText(request.data?.sourceGuestId,100);
  if(guestId && !/^[A-Za-z0-9_-]{1,100}$/.test(guestId))
    throw new HttpsError("invalid-argument","Invalid planner guest identifier.");
  const fixedId=guestId ? "guest_"+guestId : "";
  if(fixedId && (await db.collection("invitationRegistry").doc(fixedId).get()).exists)
    throw new HttpsError("already-exists","This guest already has an invitation. Use Regenerate link instead.");
  for (let i = 0; i < 5; i++) {
    const code = generateCode();
    const digest = hash(code);
    const invitation = fixedId
      ? db.collection("invitationRegistry").doc(fixedId)
      : db.collection("invitationRegistry").doc();
    const batch = db.batch();
    batch.create(db.collection("invitationCodes").doc(digest), {
      invitationId: invitation.id,
      revision: 1,
      status: "active",
    });
    batch.create(invitation, {
      ...values,
      codeDigest: digest,
      codeVault: encryptCode(code),
      revision: 1,
      status: "active",
      confirmedSeats: 0,
      cameraAccessEnabled: false,
      sourceGuestId: optionalText(request.data?.sourceGuestId,100),
      photoLimit: 50,
      photosUsed: 0,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    try {
      await batch.commit();
      return { ...oneTimeCodeResponse(invitation.id, code, 1), record: publicInvitation({
        id: invitation.id,
        data: () => ({ ...values, status: "active", revision: 1, codeDigest: digest }),
      }) };
    } catch (error) {
      if (!isDuplicate(error)) throw error;
      if(fixedId)
        throw new HttpsError("already-exists","This guest already has an invitation. Use Regenerate link instead.");
    }
  }
  throw new HttpsError("internal", "Could not issue a unique code.");
});

/** Private owner invitation register. Codes are decrypted only after owner auth. */
exports.listInvitations = onCall(configuration(), async request => {
  requireAdmin(request);
  const snapshot = await db.collection("invitationRegistry").orderBy("createdAt", "desc").limit(300).get();
  return { items: snapshot.docs.map(snapshot=>{
    const item=publicInvitation(snapshot);
    const code=item.status==="active" ? decryptCode(snapshot.get("codeVault")) : "";
    return {...item,code,linkRecoverable:Boolean(code)};
  }) };
});

/** Update guest/family information without changing the existing code. */
exports.updateInvitation = onCall(configuration({}, false), async request => {
  requireAdmin(request);
  const data = request.data || {};
  const id = idField(data.invitationId, "invitation");
  const values = registrationFields(data);
  const ref = db.collection("invitationRegistry").doc(id);
  await db.runTransaction(async tx => {
    const existing = await tx.get(ref);
    if (!existing.exists) throw new HttpsError("not-found", "Invitation not found.");
    const oldSeats = Number(existing.get("confirmedSeats") || 0);
    tx.update(ref, {
      ...values,
      confirmedSeats: values.rsvp === "Yes"
        ? Math.min(values.invitedSeats, oldSeats || values.invitedSeats)
        : 0,
      updatedAt: FieldValue.serverTimestamp(),
    });
  });
  return { saved: true, invitationId: id };
});

/**
 * Regenerate invitation: delete old code index and increment revision IN ONE
 * Firestore transaction. Concurrent rotations cannot preserve the old code.
 * Issued guest sessions have an old revision and must be rejected by the
 * protected upload and gallery endpoints (not implemented yet).
 */
exports.rotateInvitation = onCall(configuration(), async request => {
  requireAdmin(request);
  const id = idField(request.data?.invitationId, "invitation");
  const ref = db.collection("invitationRegistry").doc(id);
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = generateCode();
    const digest = hash(code);
    const nextIndex = db.collection("invitationCodes").doc(digest);
    try {
      const revision = await db.runTransaction(async tx => {
        const [oldSnap, codeSnap] = await Promise.all([tx.get(ref), tx.get(nextIndex)]);
        if (!oldSnap.exists)
          throw new HttpsError("not-found", "Invitation not found.");
        if (codeSnap.exists)
          throw new HttpsError("already-exists", "Code collision; retry.");
        const old = oldSnap.data();
        const nextRevision = Number(old.revision || 1) + 1;
        const previousHash = old.codeDigest || null;
        if (previousHash) tx.delete(db.collection("invitationCodes").doc(previousHash));
        tx.create(nextIndex, { invitationId: id, revision: nextRevision, status: "active" });
        tx.update(ref, {
          codeDigest: digest,
          codeVault: encryptCode(code),
          status: "active",
          revision: nextRevision,
          rotatedAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        });
        return nextRevision;
      });
      return oneTimeCodeResponse(id, code, revision);
    } catch (error) {
      if (!isDuplicate(error)) throw error;
    }
  }
  throw new HttpsError("internal", "Could not generate a new code.");
});

/** Disable access without deleting invitation history. Re-issue via Rotate. */
exports.revokeInvitation = onCall(configuration({}, false), async request => {
  requireAdmin(request);
  const id = idField(request.data?.invitationId, "invitation");
  const ref = db.collection("invitationRegistry").doc(id);
  await db.runTransaction(async tx => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new HttpsError("not-found", "Invitation not found.");
    const old = snap.data();
    if (old.codeDigest)
      tx.delete(db.collection("invitationCodes").doc(old.codeDigest));
    tx.update(ref, {
      status: "revoked",
      codeDigest: null,
      codeVault: null,
      revision: Number(old.revision || 1) + 1,
      updatedAt: FieldValue.serverTimestamp(),
      revokedAt: FieldValue.serverTimestamp(),
    });
  });
  return { revoked: true, invitationId: id };
});

/** Camera access is explicitly controlled per invitation by an owner.
 * It can be turned on/off without affecting other guests or using a timer. */
exports.setInvitationCameraAccess = onCall(configuration({}, false), async request => {
  requireAdmin(request);
  const id=idField(request.data?.invitationId,"invitation");
  if(typeof request.data?.enabled !== "boolean")
    throw new HttpsError("invalid-argument","Specify whether camera access is enabled.");
  const ref=db.collection("invitationRegistry").doc(id);
  await db.runTransaction(async tx=>{
    const snap=await tx.get(ref);
    if(!snap.exists || snap.get("status")!=="active")
      throw new HttpsError("not-found","Active invitation not found.");
    tx.update(ref,{
      cameraAccessEnabled:request.data.enabled,
      updatedAt:FieldValue.serverTimestamp()
    });
  });
  return {invitationId:id,cameraAccessEnabled:request.data.enabled};
});

/** Remove one invitation and all its photos, not merely hide its row.
 * The code is revoked before deleting files, so no new upload can finalize.
 * A failure retains the deleting invitation for retry and never reports success.
 */
exports.deleteInvitationAndPhotos = onCall(configuration({
  secrets:[CODE_SECRET,DRIVE_OAUTH_SECRET],timeoutSeconds:120,maxInstances:3
}),async request=>{
  requireAdmin(request);
  const id=idField(request.data?.invitationId,"invitation");
  const ref=db.collection("invitationRegistry").doc(id);
  const state=await db.runTransaction(async tx=>{
    const snap=await tx.get(ref);
    if(!snap.exists)return "absent";
    if(snap.get("status")==="deleting")return "deleting";
    const digest=snap.get("codeDigest");
    if(digest)tx.delete(db.collection("invitationCodes").doc(digest));
    tx.update(ref,{
      status:"deleting",codeDigest:null,codeVault:null,cameraAccessEnabled:false,
      revision:Number(snap.get("revision")||1)+1,
      deletionStartedAt:FieldValue.serverTimestamp(),
    });
    return "started";
  });
  if(state==="absent")return {deleted:true,alreadyDeleted:true};

  const photoDocs=await db.collection("photoUploads").where("invitationId","==",id).get();
  const pendingDocs=await db.collection("pendingPhotoUploads").where("invitationId","==",id).get();
  const guestSessions=await db.collection("guestSessions").where("invitationId","==",id).get();
  // If the invitation has no archived or pending uploads, it is safe to
  // remove immediately without requiring Google Drive credentials.
  if(photoDocs.size || pendingDocs.size){
    const {drive,sheets}=driveServices();
    for(const [folderId,variant] of [
      [DRIVE_RAW_FOLDER_ID,"raw"],[DRIVE_WATERMARKED_FOLDER_ID,"watermarked"]
    ]){
      let token=undefined;
      do {
        const response=await drive.files.list({
          q:"trashed = false and '"+folderId+
            "' in parents and appProperties has { key='invitationId' and value='"+id+"' }",
          fields:"nextPageToken,files(id,mimeType,appProperties,parents,trashed)",
          pageSize:1000,pageToken:token
        });
        token=response.data.nextPageToken;
        for(const file of response.data.files||[]){
          if(file.appProperties?.invitationId!==id ||
             file.appProperties?.variant!==variant ||
             file.mimeType!=="image/jpeg" ||
             !file.parents?.includes(folderId))continue;
          try {await drive.files.delete({fileId:file.id});}
          catch(error){if(error?.code!==404 && error?.response?.status!==404)throw error;}
        }
      }while(token);
    }
    // Remove this invitation's rows from the protected audit sheet. Read
    // positions immediately before a descending batch deletion, so other
    // invitation logs are not accidentally removed.
    const spreadsheet=await sheets.spreadsheets.get({
      spreadsheetId:PHOTO_LOG_SPREADSHEET_ID,
      fields:"sheets(properties(sheetId,title))"
    });
    const sheet=spreadsheet.data.sheets?.find(x=>x.properties?.title==="Photo Log");
    if(!sheet)throw new HttpsError("failed-precondition","Photo Log sheet missing.");
    const cells=await sheets.spreadsheets.values.get({
      spreadsheetId:PHOTO_LOG_SPREADSHEET_ID,range:"'Photo Log'!A:C"
    });
    const rows=cells.data.values || [];
    const indexes=rows.flatMap((row,index)=>index>0 && row[2]===id?[index]:[])
      .sort((a,b)=>b-a);
    if(indexes.length){
      await sheets.spreadsheets.batchUpdate({
        spreadsheetId:PHOTO_LOG_SPREADSHEET_ID,
        requestBody:{requests:indexes.map(index=>({
          deleteDimension:{range:{
            sheetId:sheet.properties.sheetId,dimension:"ROWS",
            startIndex:index,endIndex:index+1
          }}
        }))}
      });
    }
  }
  // Only after Drive and Sheet deletion have succeeded, remove records.
  for(const items of [photoDocs.docs,pendingDocs.docs,guestSessions.docs]){
    for(let i=0;i<items.length;i+=350){
      const batch=db.batch();
      for(const docSnap of items.slice(i,i+350))batch.delete(docSnap.ref);
      await batch.commit();
    }
  }
  const finalSnap=await ref.get();
  const linkedGuest=finalSnap.get("sourceGuestId");
  const cleanup=db.batch();
  cleanup.delete(ref);
  if(linkedGuest && /^[A-Za-z0-9_-]{1,100}$/.test(linkedGuest))
    cleanup.delete(db.doc("weddings/main/guests/"+linkedGuest));
  await cleanup.commit();
  return {
    deleted:true,photosDeleted:photoDocs.size,
    planningGuestDeleted:Boolean(linkedGuest)
  };
});

/** Return only public-safe guest invitation details after a bearer code is
 * validated. No contact information or private organizer data is exposed. */
exports.getInvitationDetails = onCall(configuration({maxInstances:8}),async request=>{
  requireGuest(request);
  const code=normalizeCode(request.data?.code);
  if(!CODE_PATTERN.test(code))
    throw new HttpsError("invalid-argument","Invalid invitation code.");
  await recordAttempt(request);
  const digest=hash(code);
  const index=await db.collection("invitationCodes").doc(digest).get();
  if(!index.exists || index.get("status")!=="active")
    throw new HttpsError("permission-denied","Invitation link expired.");
  const snap=await db.collection("invitationRegistry").doc(index.get("invitationId")).get();
  if(!snap.exists || snap.get("status")!=="active" ||
     snap.get("codeDigest")!==digest ||
     Number(snap.get("revision"))!==Number(index.get("revision")))
    throw new HttpsError("permission-denied","Invitation link expired.");
  let rsvp=snap.get("rsvp") || "Pending";
  let confirmedSeats=Number(snap.get("confirmedSeats")||0);
  let partyLabel=optionalText(snap.get("partyLabel"),120);
  let invitedSeats=Number(snap.get("invitedSeats")||1);
  const sourceGuestId=optionalText(snap.get("sourceGuestId"),100);
  if(sourceGuestId && /^[A-Za-z0-9_-]{1,100}$/.test(sourceGuestId)){
    const guest=await db.doc("weddings/main/guests/"+sourceGuestId).get();
    if(guest.exists){
      rsvp=guest.get("rsvp") || rsvp;
      confirmedSeats=Number(guest.get("confirmed")||0);
      partyLabel=optionalText(guest.get("name"),120)||partyLabel;
      const currentSeats=Number(guest.get("seats"));
      if(Number.isInteger(currentSeats)&&currentSeats>=1&&currentSeats<=30)invitedSeats=currentSeats;
    }
  }
  return {
    partyLabel,
    invitedSeats,
    rsvp,
    confirmedSeats:rsvp==="Yes"?Math.min(invitedSeats,Math.max(0,confirmedSeats)):0,
  };
});

/**
 * Code redemption is serialized with rotations/revocations using a transaction.
 * The session binds to the CURRENT invitation revision, not just a guest name.
 */
exports.redeemInvitation = onCall(configuration({ maxInstances: 8 }), async request => {
  requireGuest(request);
  const code = normalizeCode(request.data?.code);
  if (!CODE_PATTERN.test(code))
    throw new HttpsError("invalid-argument", "Invalid code format.");
  await recordAttempt(request);
  const digest = hash(code);
  const indexRef = db.collection("invitationCodes").doc(digest);
  const sessionRef = db.collection("guestSessions").doc(request.auth.uid);
  const result = await db.runTransaction(async tx => {
    const indexSnap = await tx.get(indexRef);
    if (!indexSnap.exists || indexSnap.get("status") !== "active")
      throw new HttpsError("permission-denied", "Invalid or expired invitation.");
    const invitationId = indexSnap.get("invitationId");
    const invitationRef = db.collection("invitationRegistry").doc(invitationId);
    const activeSnap = await tx.get(invitationRef);
    if (!activeSnap.exists || activeSnap.get("status") !== "active" ||
        activeSnap.get("codeDigest") !== digest ||
        Number(activeSnap.get("revision")) !== Number(indexSnap.get("revision")))
      throw new HttpsError("permission-denied", "Invalid or expired invitation.");
    const manualEnabled=activeSnap.get("cameraAccessEnabled") === true;
    // Redemption is allowed even while the camera is closed: the guest can
    // view their invitation and return when access is enabled.
    const validUntil=Timestamp.fromMillis(Date.now()+30*24*60*60*1000);
    tx.set(sessionRef, {
      invitationId,
      revision:Number(activeSnap.get("revision")),
      validUntil,
      redeemedAt:FieldValue.serverTimestamp(),
    });
    return {
      partyLabel:activeSnap.get("partyLabel") || "",
      invitedSeats:Number(activeSnap.get("invitedSeats") || 1),
      rsvp:activeSnap.get("rsvp") || "Pending",
      confirmedSeats:Number(activeSnap.get("confirmedSeats") || 0),
      photoLimit:Number(activeSnap.get("photoLimit") || 50),
      photosUsed:Number(activeSnap.get("photosUsed") || 0),
      manualEnabled,
    };
  });
  const window=await cameraWindow(result.manualEnabled);
  return {
    verified: true,
    cameraOpen: window.cameraOpen,
    invitation: result,
    photoLimit: result.photoLimit,
    photosUsed: result.photosUsed,
    photosRemaining: Math.max(0, result.photoLimit - result.photosUsed),
    // Only the matching invited party's own details are returned after code verification.
    openAt: window.openAt,
    closeAt: window.closeAt,
  };
});

/**
 * A reusable server-side validation for future protected photo endpoints.
 * Re-read invitation + session for EVERY upload/download request. Never trust
 * a previously returned cameraOpen flag or guest-supplied invitationId.
 */
async function activeGuestSession(uid) {
  const session = await db.collection("guestSessions").doc(uid).get();
  if (!session.exists)
    throw new HttpsError("permission-denied", "Please enter your invitation code.");
  const sessionData = session.data();
  const invitation = await db.collection("invitationRegistry").doc(sessionData.invitationId).get();
  if (!invitation.exists || invitation.get("status") !== "active" ||
      Number(invitation.get("revision")) !== Number(sessionData.revision) ||
      !invitation.get("codeDigest") ||
      !sessionData.validUntil?.toMillis ||
      sessionData.validUntil.toMillis() <= Date.now()) {
    throw new HttpsError("permission-denied", "This invitation session has expired. Enter the current code.");
  }
  const photoLimit = Number(invitation.get("photoLimit") || 50);
  const photosUsed = Number(invitation.get("photosUsed") || 0);
  return {
    invitationId: invitation.id,
    revision: Number(invitation.get("revision")),
    partyLabel: invitation.get("partyLabel") || "",
    cameraAccessEnabled: invitation.get("cameraAccessEnabled") === true,
    photoLimit,
    photosUsed,
    photosRemaining: Math.max(0, photoLimit - photosUsed),
  };
}
exports.checkGuestSession = onCall(configuration({}, false), async request => {
  requireGuest(request);
  const session = await activeGuestSession(request.auth.uid);
  const window = await cameraWindow(session.cameraAccessEnabled);
  return {
    valid: true,
    cameraOpen: window.cameraOpen,
    openAt: window.openAt,
    closeAt: window.closeAt,
    ...session,
  };
});


/**
 * Prepare two direct-to-Drive resumable uploads. The guest never receives the
 * Google OAuth access token; only short-lived resumable session URLs.
 */
// A durable browser outbox may reconnect after a page is closed. Derive a
// stable upload ID from a random capture ID and the authenticated UID.
// Only the server can read the pending record or its resumable session URLs.
async function beginDurablePhotoUpload(request, session, captureId) {
  const uid=request.auth.uid;
  const uploadId=createHash("sha256").update(uid+":"+captureId).digest("hex").slice(0,24);
  const rawBytes=positiveInt(request.data?.rawBytes,"RAW photo size");
  const watermarkedBytes=positiveInt(request.data?.watermarkedBytes,"watermarked photo size");
  const meta=captureMeta(request.data||{});
  const pendingRef=db.collection("pendingPhotoUploads").doc(uploadId);
  const uploadRef=db.collection("photoUploads").doc(uploadId);
  const preparationNonce=randomBytes(12).toString("hex");
  const suffix=uploadId.slice(-10);
  const rawName="AJ_"+session.invitationId+"_"+suffix+"_RAW.jpg";
  const watermarkedName="AJ_"+session.invitationId+"_"+suffix+"_WATERMARKED.jpg";
  const now=Date.now();
  const window=await cameraWindow(session.cameraAccessEnabled);
  const decision=await db.runTransaction(async tx=>{
    const snap=await tx.get(pendingRef);
    const existing=await tx.get(uploadRef);
    if(snap.exists){
      const p=snap.data();
      if(p.sessionUid!==uid || p.invitationId!==session.invitationId ||
         Number(p.revision)!==session.revision || p.captureId!==captureId ||
         p.rawBytes!==rawBytes || p.watermarkedBytes!==watermarkedBytes)
        throw new HttpsError("permission-denied","This capture belongs to another invitation or differs from its original data.");
      if(existing.exists){
        const f=existing.data();
        if(f.sessionUid!==uid || f.invitationId!==session.invitationId ||
           Number(f.revision)!==session.revision)
          throw new HttpsError("permission-denied","This photograph belongs to another invitation.");
        return {finalized:{
          ok:true,uploadId,frameNumber:Number(f.frameNumber),
          photosUsed:Math.max(session.photosUsed,Number(f.photosUsedAfter||0)),
          photoLimit:session.photoLimit,
          photosRemaining:session.photosRemaining,
          rawFileId:f.rawFileId,watermarkedFileId:f.watermarkedFileId,
        }};
      }
      if(!p.expireAt?.toMillis || p.expireAt.toMillis()<=now)
        throw new HttpsError("failed-precondition","The saved upload session expired.");
      if(p.status==="uploading" && p.rawUploadUrl && p.watermarkedUploadUrl)
        return {rawUploadUrl:p.rawUploadUrl,watermarkedUploadUrl:p.watermarkedUploadUrl,resuming:true};
      if(p.status!=="preparing")
        throw new HttpsError("failed-precondition","This capture is no longer available for upload.");
      if(Number(p.prepareUntil||0)>now)
        throw new HttpsError("unavailable","This capture is still preparing. Please retry.");
      // A previous preparation timed out before any URLs were returned.
      // No guest can have started uploading to those abandoned sessions.
      tx.update(pendingRef,{preparationNonce,prepareUntil:now+90000});
      return {prepare:true};
    }
    if(existing.exists)throw new HttpsError("failed-precondition","Capture record is unavailable.");
    if(!window.cameraOpen)throw new HttpsError("failed-precondition","The wedding camera is closed.");
    if(session.photosRemaining<=0)throw new HttpsError("resource-exhausted","This invitation's film is full.");
    tx.create(pendingRef,{
      uploadId,captureId,sessionUid:uid,invitationId:session.invitationId,
      revision:session.revision,partyLabel:session.partyLabel,rawBytes,watermarkedBytes,
      ...meta,capturedAtIso:meta.clientCapturedAt&&!Number.isNaN(Date.parse(meta.clientCapturedAt))
        ?new Date(meta.clientCapturedAt).toISOString():new Date().toISOString(),
      status:"preparing",preparationNonce,prepareUntil:now+90000,
      createdAt:FieldValue.serverTimestamp(),expireAt:Timestamp.fromMillis(now+24*60*60*1000),
    });
    return {prepare:true};
  });
  if(decision.finalized)return {uploadId,finalized:decision.finalized};
  let urls=decision;
  if(decision.prepare){
    try{
      const {auth}=driveServices();
      const [rawUploadUrl,watermarkedUploadUrl]=await Promise.all([
        createResumableDriveUpload(auth,{folderId:DRIVE_RAW_FOLDER_ID,fileName:rawName,bytes:rawBytes,uploadId,invitationId:session.invitationId,sessionUid:uid,variant:"raw"}),
        createResumableDriveUpload(auth,{folderId:DRIVE_WATERMARKED_FOLDER_ID,fileName:watermarkedName,bytes:watermarkedBytes,uploadId,invitationId:session.invitationId,sessionUid:uid,variant:"watermarked"}),
      ]);
      await db.runTransaction(async tx=>{
        const snap=await tx.get(pendingRef);
        if(!snap.exists||snap.get("status")!=="preparing"||snap.get("preparationNonce")!==preparationNonce)
          throw new HttpsError("unavailable","Capture preparation changed. Please retry.");
        tx.update(pendingRef,{status:"uploading",rawUploadUrl,watermarkedUploadUrl,
          preparationNonce:FieldValue.delete(),prepareUntil:FieldValue.delete()});
      });
      urls={rawUploadUrl,watermarkedUploadUrl,resuming:false};
    }catch(error){
      // Never delete a capture's stable record after an ambiguous failure.
      await db.runTransaction(async tx=>{
        const snap=await tx.get(pendingRef);
        if(snap.exists&&snap.get("status")==="preparing"&&snap.get("preparationNonce")===preparationNonce)
          tx.update(pendingRef,{prepareUntil:0});
      }).catch(()=>{});
      throw error;
    }
  }
  return {uploadId,resuming:urls.resuming===true,
    raw:{uploadUrl:urls.rawUploadUrl,fileName:rawName},
    watermarked:{uploadUrl:urls.watermarkedUploadUrl,fileName:watermarkedName},
    photosRemaining:session.photosRemaining};
}

exports.beginGuestPhotoUpload = onCall(driveConfiguration(), async request => {
  requireGuest(request);
  const session = await activeGuestSession(request.auth.uid);
  if(request.data?.captureId!==undefined){
    const captureId=String(request.data.captureId);
    if(!/^[a-f0-9]{32}$/.test(captureId))
      throw new HttpsError("invalid-argument","Invalid capture identifier.");
    return beginDurablePhotoUpload(request,session,captureId);
  }
  const window = await cameraWindow(session.cameraAccessEnabled);
  if (!window.cameraOpen)
    throw new HttpsError("failed-precondition", "The wedding camera is closed.");

  if (session.photosRemaining <= 0)
    throw new HttpsError("resource-exhausted", "This invitation's 50-photo film roll is full.");

  const rawBytes = positiveInt(request.data?.rawBytes, "RAW photo size");
  const watermarkedBytes = positiveInt(request.data?.watermarkedBytes, "watermarked photo size");
  const meta = captureMeta(request.data || {});
  const uploadId = randomBytes(12).toString("hex");
  const suffix = uploadId.slice(-10);
  const rawName = "AJ_" + session.invitationId + "_" + suffix + "_RAW.jpg";
  const watermarkedName = "AJ_" + session.invitationId + "_" + suffix + "_WATERMARKED.jpg";
  const capturedAtIso = meta.clientCapturedAt && !Number.isNaN(Date.parse(meta.clientCapturedAt))
    ? new Date(meta.clientCapturedAt).toISOString()
    : new Date().toISOString();

  const pendingRef = db.collection("pendingPhotoUploads").doc(uploadId);
  await pendingRef.create({
    uploadId,
    sessionUid: request.auth.uid,
    invitationId: session.invitationId,
    revision: session.revision,
    partyLabel: session.partyLabel,
    rawBytes,
    watermarkedBytes,
    ...meta,
    capturedAtIso,
    status: "uploading",
    createdAt: FieldValue.serverTimestamp(),
    expireAt: Timestamp.fromMillis(Date.now() + 60 * 60 * 1000),
  });

  try {
    const { auth } = driveServices();
    const rawUploadUrl = await createResumableDriveUpload(auth, {
      folderId: DRIVE_RAW_FOLDER_ID,
      fileName: rawName,
      bytes: rawBytes,
      uploadId,
      invitationId: session.invitationId,
      sessionUid: request.auth.uid,
      variant: "raw",
    });
    const watermarkedUploadUrl = await createResumableDriveUpload(auth, {
      folderId: DRIVE_WATERMARKED_FOLDER_ID,
      fileName: watermarkedName,
      bytes: watermarkedBytes,
      uploadId,
      invitationId: session.invitationId,
      sessionUid: request.auth.uid,
      variant: "watermarked",
    });

    return {
      uploadId,
      raw: { uploadUrl: rawUploadUrl, fileName: rawName },
      watermarked: { uploadUrl: watermarkedUploadUrl, fileName: watermarkedName },
      photosRemaining: session.photosRemaining,
    };
  } catch (error) {
    await pendingRef.delete().catch(() => {});
    throw error;
  }
});

/**
 * A Drive PUT can complete even when the browser cannot read the response.
 * Recover the receipt by searching for the server-assigned upload ID, then
 * verify its parent, private metadata, owner session and exact JPEG size.
 */
async function recoverDriveReceipt(drive, auth, expected) {
  const query = "trashed = false and '" + expected.folderId +
    "' in parents and appProperties has { key='uploadId' and value='" +
    expected.uploadId + "' } and appProperties has { key='variant' and value='" +
    expected.variant + "' }";
  for (let attempt = 0; attempt < 3; attempt++) {
    const response = await drive.files.list({
      q: query,
      spaces: "drive",
      fields: "nextPageToken,files(id)",
      pageSize: 10,
    });
    const files = response.data.files || [];
    if (response.data.nextPageToken || files.length > 1)
      throw new HttpsError("failed-precondition", "Multiple files match this photo receipt.");
    if (files.length === 1)
      return verifiedDriveFile(auth, files[0].id, expected);
    if (attempt < 2) await new Promise(resolve => setTimeout(resolve, 800 * (attempt + 1)));
  }
  throw new HttpsError("not-found", "The uploaded photo is not yet confirmed in Drive.");
}

exports.confirmGuestPhotoVariant = onCall(driveConfiguration(), async request => {
  requireGuest(request);
  const uploadId = String(request.data?.uploadId || "");
  const variant = request.data?.variant;
  if (!/^[a-f0-9]{24}$/.test(uploadId) || !["raw","watermarked"].includes(variant))
    throw new HttpsError("invalid-argument", "Invalid photo receipt.");
  const snapshot = await db.collection("pendingPhotoUploads").doc(uploadId).get();
  if (!snapshot.exists) throw new HttpsError("not-found", "Photo upload session unavailable.");
  const pending = snapshot.data();
  if (pending.sessionUid !== request.auth.uid)
    throw new HttpsError("permission-denied", "This upload belongs to another session.");
  if (pending.status !== "uploading" || !pending.expireAt?.toMillis || pending.expireAt.toMillis() <= Date.now())
    throw new HttpsError("failed-precondition", "This photo upload session is no longer active.");
  const session = await activeGuestSession(request.auth.uid);
  if (session.invitationId !== pending.invitationId || session.revision !== Number(pending.revision))
    throw new HttpsError("permission-denied", "The invitation changed during uploading.");
  const { drive, auth } = driveServices();
  const file = await recoverDriveReceipt(drive, auth, {
    folderId: variant === "raw" ? DRIVE_RAW_FOLDER_ID : DRIVE_WATERMARKED_FOLDER_ID,
    uploadId,
    invitationId: pending.invitationId,
    sessionUid: request.auth.uid,
    variant,
    bytes: positiveInt(variant === "raw" ? pending.rawBytes : pending.watermarkedBytes, "photo size"),
  });
  return { id: file.id };
});

/**
 * Verify the uploaded Drive files, atomically consume one invitation frame,
 * then append a read-only audit row to the Google Sheet.
 */
exports.finalizeGuestPhotoUpload = onCall(driveConfiguration(), async request => {
  requireGuest(request);
  const uploadId = String(request.data?.uploadId || "").trim();
  if (!/^[a-f0-9]{24}$/.test(uploadId))
    throw new HttpsError("invalid-argument", "Invalid photo upload.");

  const rawFileId = idField(request.data?.rawFileId, "RAW file");
  const watermarkedFileId = idField(request.data?.watermarkedFileId, "watermarked file");
  const pendingRef = db.collection("pendingPhotoUploads").doc(uploadId);
  const pendingSnap = await pendingRef.get();
  if (!pendingSnap.exists)
    throw new HttpsError("not-found", "This photo upload session is no longer available.");
  const pending = pendingSnap.data();

  if (pending.sessionUid !== request.auth.uid)
    throw new HttpsError("permission-denied", "This photo upload belongs to another session.");

  const session = await activeGuestSession(request.auth.uid);
  if (session.invitationId !== pending.invitationId || session.revision !== Number(pending.revision))
    throw new HttpsError("permission-denied", "The invitation changed before this photo finished uploading.");

  const { drive, sheets, auth } = driveServices();
  const [rawFile, watermarkedFile] = await Promise.all([
    verifiedDriveFile(auth, rawFileId, {
      folderId: DRIVE_RAW_FOLDER_ID,
      uploadId,
      invitationId: pending.invitationId,
      sessionUid: request.auth.uid,
      variant: "raw",
      bytes: positiveInt(pending.rawBytes, "RAW photo size"),
    }),
    verifiedDriveFile(auth, watermarkedFileId, {
      folderId: DRIVE_WATERMARKED_FOLDER_ID,
      uploadId,
      invitationId: pending.invitationId,
      sessionUid: request.auth.uid,
      variant: "watermarked",
      bytes: positiveInt(pending.watermarkedBytes, "wedding photo size"),
    }),
  ]);

  const uploadRef = db.collection("photoUploads").doc(uploadId);
  let result;
  try {
    result = await db.runTransaction(async tx => {
      const existing = await tx.get(uploadRef);
      const pendingState = await tx.get(pendingRef);
      if (existing.exists) {
        const data = existing.data();
        if (data.sessionUid !== request.auth.uid)
          throw new HttpsError("permission-denied", "This upload belongs to another guest session.");
        return {
          frameNumber: Number(data.frameNumber || 0),
          photosUsed: Number(data.photosUsedAfter || 0),
          photoLimit: Number(data.photoLimit || 50),
          alreadyFinalized: true,
        };
      }

      if (!pendingState.exists || pendingState.get("status") !== "uploading")
        throw new HttpsError("failed-precondition","This upload was cancelled or expired.");
      const invitationRef = db.collection("invitationRegistry").doc(pending.invitationId);
      const invitation = await tx.get(invitationRef);
      if (
        !invitation.exists ||
        invitation.get("status") !== "active" ||
        Number(invitation.get("revision")) !== Number(pending.revision)
      ) {
        throw new HttpsError("permission-denied", "This invitation was replaced or revoked.");
      }

      const photoLimit = Number(invitation.get("photoLimit") || 50);
      const photosUsed = Number(invitation.get("photosUsed") || 0);
      if (photosUsed >= photoLimit)
        throw new HttpsError("resource-exhausted", "This invitation's photo limit has been reached.");

      const frameNumber = photosUsed + 1;
      tx.update(invitationRef, {
        photosUsed: frameNumber,
        updatedAt: FieldValue.serverTimestamp(),
      });
      tx.set(uploadRef, {
        uploadId,
        invitationId: pending.invitationId,
        revision: Number(pending.revision),
        sessionUid: request.auth.uid,
        partyLabel: pending.partyLabel || "",
        frameNumber,
        orientation: pending.orientation || "portrait",
        effect: pending.effect || "natural",
        camera: pending.camera || "back",
        capturedAtIso: pending.capturedAtIso || new Date().toISOString(),
        rawFileId,
        rawFileUrl: rawFile.webViewLink || "",
        rawBytes: Number(rawFile.size || pending.rawBytes || 0),
        watermarkedFileId,
        watermarkedFileUrl: watermarkedFile.webViewLink || "",
        watermarkedBytes: Number(watermarkedFile.size || pending.watermarkedBytes || 0),
        photoLimit,
        photosUsedAfter: frameNumber,
        sheetLogged: false,
        createdAt: FieldValue.serverTimestamp(),
      });
      tx.set(pendingRef, {
        status: "finalized",
        rawUploadUrl:FieldValue.delete(),
        watermarkedUploadUrl:FieldValue.delete(),
        finalizedAt: FieldValue.serverTimestamp(),
      }, { merge: true });

      return { frameNumber, photosUsed: frameNumber, photoLimit, alreadyFinalized: false };
    });
  } catch (error) {
    if (error?.code === "resource-exhausted") {
      await Promise.all([
        safeDeleteDriveFile(drive, rawFileId),
        safeDeleteDriveFile(drive, watermarkedFileId),
      ]);
    }
    throw error;
  }

  const photosRemaining = Math.max(0, result.photoLimit - result.photosUsed);
  if (!result.alreadyFinalized) {
    const row = [
      pending.capturedAtIso || new Date().toISOString(),
      uploadId,
      pending.invitationId,
      pending.partyLabel || "",
      result.frameNumber,
      pending.orientation || "portrait",
      pending.effect || "natural",
      pending.camera || "back",
      request.auth.uid,
      rawFileId,
      rawFile.webViewLink || "",
      Number(rawFile.size || pending.rawBytes || 0),
      "Uploaded",
      "Uploaded",
      watermarkedFileId,
      watermarkedFile.webViewLink || "",
      Number(watermarkedFile.size || pending.watermarkedBytes || 0),
      "Uploaded",
      "",
    ];

    try {
      await appendPhotoLog(sheets, row);
      await uploadRef.set({ sheetLogged: true, sheetLoggedAt: FieldValue.serverTimestamp() }, { merge: true });
    } catch (error) {
      console.error("Photo uploaded but Sheet log append failed", uploadId, error);
      await uploadRef.set({
        sheetLogged: false,
        sheetLogError: optionalText(error?.message || "Sheet log failed", 500),
      }, { merge: true });
    }
  }

  return {
    ok: true,
    uploadId,
    frameNumber: result.frameNumber,
    photosUsed: result.photosUsed,
    photosRemaining,
    photoLimit: result.photoLimit,
    rawFileId,
    watermarkedFileId,
  };
});

/**
 * Best-effort cleanup when one of the browser-to-Drive PUTs fails.
 */
exports.cancelGuestPhotoUpload = onCall(driveConfiguration(), async request => {
  requireGuest(request);
  const uploadId = String(request.data?.uploadId || "").trim();
  if (!/^[a-f0-9]{24}$/.test(uploadId))
    throw new HttpsError("invalid-argument", "Invalid photo upload.");

  const pendingRef = db.collection("pendingPhotoUploads").doc(uploadId);
  // Mark cancellation atomically before deleting any Drive object. A delayed
  // retry must never remove a photo that has already been finalized.
  const pending = await db.runTransaction(async tx => {
    const snap=await tx.get(pendingRef);
    if(!snap.exists)return null;
    if(snap.get("sessionUid")!==request.auth.uid)
      throw new HttpsError("permission-denied","This upload belongs to another session.");
    const committed=await tx.get(db.collection("photoUploads").doc(uploadId));
    if(committed.exists || snap.get("status")==="finalized")return null;
    // A complete reported pair may be recoverable after a transient verification
    // failure. Keep the pending record and files, rather than destroying memories.
    const hasPair = [request.data?.rawFileId,request.data?.watermarkedFileId]
      .every(id => /^[A-Za-z0-9_-]{10,100}$/.test(String(id || "")));
    if(hasPair && snap.get("status")==="uploading") {
      tx.set(pendingRef,{finalizationNeedsRetry:true,lastFinalizeFailureAt:FieldValue.serverTimestamp()},{merge:true});
      return {preservePair:true};
    }
    tx.set(pendingRef,{status:"cancelled",rawUploadUrl:FieldValue.delete(),
      watermarkedUploadUrl:FieldValue.delete(),cancelledAt:FieldValue.serverTimestamp()},
      {merge:true});
    return snap.data();
  });
  if(!pending)return {ok:true,alreadyFinalized:true};
  if(pending.preservePair)return {ok:true,preserved:true};

  const { drive, auth } = driveServices();
  const candidates = [
    { id: optionalText(request.data?.rawFileId, 150), folderId: DRIVE_RAW_FOLDER_ID, variant: "raw" },
    { id: optionalText(request.data?.watermarkedFileId, 150), folderId: DRIVE_WATERMARKED_FOLDER_ID, variant: "watermarked" },
  ];

  for (const item of candidates) {
    if (!item.id) continue;
    try {
      await verifiedDriveFile(auth, item.id, {
        folderId: item.folderId,
        uploadId,
        invitationId: pending.invitationId,
        sessionUid: request.auth.uid,
        variant: item.variant,
      });
      await safeDeleteDriveFile(drive, item.id);
    } catch (error) {
      console.warn("Skipped upload cleanup", item.id, error?.message);
    }
  }

  return { ok: true };
});

/**
 * Organizer diagnostic used by Wedding Studio to confirm that the OAuth token,
 * Drive folders, and tracking Sheet are reachable.
 */
exports.driveStorageStatus = onCall(driveConfiguration({ maxInstances: 3 }), async request => {
  requireAdmin(request);
  const { drive, sheets } = driveServices();
  const [parent, raw, watermarked, sheet] = await Promise.all([
    drive.files.get({ fileId: DRIVE_PARENT_FOLDER_ID, fields: "id,name,webViewLink,mimeType,trashed" }),
    drive.files.get({ fileId: DRIVE_RAW_FOLDER_ID, fields: "id,name,webViewLink,mimeType,trashed" }),
    drive.files.get({ fileId: DRIVE_WATERMARKED_FOLDER_ID, fields: "id,name,webViewLink,mimeType,trashed" }),
    sheets.spreadsheets.get({
      spreadsheetId: PHOTO_LOG_SPREADSHEET_ID,
      fields: "spreadsheetId,spreadsheetUrl,properties.title",
    }),
  ]);

  return {
    connected: true,
    parent: parent.data,
    raw: raw.data,
    watermarked: watermarked.data,
    sheet: sheet.data,
  };
});

exports.listPhotoUploads = onCall(configuration({}, false), async request => {
  requireAdmin(request);
  const requested = Number(request.data?.limit || 200);
  const limit = Math.max(1, Math.min(500, Number.isFinite(requested) ? requested : 200));
  const snapshot = await db.collection("photoUploads")
    .orderBy("createdAt", "desc")
    .limit(limit)
    .get();

  return {
    items: snapshot.docs.map(docSnap => {
      const value = docSnap.data();
      return {
        uploadId: docSnap.id,
        invitationId: value.invitationId || "",
        partyLabel: value.partyLabel || "",
        frameNumber: Number(value.frameNumber || 0),
        orientation: value.orientation || "",
        effect: value.effect || "",
        camera: value.camera || "",
        capturedAt: value.capturedAtIso || value.createdAt?.toDate?.().toISOString() || null,
        rawFileUrl: value.rawFileUrl || "",
        watermarkedFileUrl: value.watermarkedFileUrl || "",
        rawBytes: Number(value.rawBytes || 0),
        watermarkedBytes: Number(value.watermarkedBytes || 0),
        sheetLogged: value.sheetLogged === true,
      };
    }),
  };
});



/**
 * RSVP by invitation holder, without registration.
 * The transaction reads the session and CURRENT invitation revision, so old
 * sessions cannot edit RSVPs after a code is rotated or revoked.
 */
function rsvpDeadlinePassed(deadline, now=Date.now()) {
  if(typeof deadline!=="string"||!/^20\d{2}-\d{2}-\d{2}$/.test(deadline))return false;
  const localDate=new Date(now+8*3600000).toISOString().slice(0,10);
  return localDate>deadline;
}
exports.respondToInvitation = onCall(configuration({}, false), async request => {
  requireGuest(request);
  const rsvp = enumField(request.data?.rsvp, ["Yes", "No", "Maybe"], "RSVP", "");
  const sessionRef = db.collection("guestSessions").doc(request.auth.uid);
  const result = await db.runTransaction(async tx => {
    const session = await tx.get(sessionRef);
    if (!session.exists)
      throw new HttpsError("permission-denied", "Please verify the invitation first.");
    const { invitationId, revision, validUntil } = session.data();
    if (!validUntil?.toMillis || Date.now() >= validUntil.toMillis())
      throw new HttpsError("permission-denied", "This invitation session has expired.");
    const invitationRef = db.collection("invitationRegistry").doc(invitationId);
    const invitation = await tx.get(invitationRef);
    if (!invitation.exists || invitation.get("status") !== "active" ||
        Number(invitation.get("revision")) !== Number(revision))
      throw new HttpsError("permission-denied", "This code was replaced or revoked. Open the latest invitation link.");

    // UI visibility is not authorization: enforce the couple's selected
    // confirmation channel on the server as well.
    const details=await tx.get(db.doc("publicWeddingDetails/current"));
    if(details.get("rsvpMode")==="Messenger only")
      throw new HttpsError("failed-precondition","Please confirm attendance through Messenger.");
    if(rsvpDeadlinePassed(details.get("rsvpDeadline")))
      throw new HttpsError("failed-precondition","The RSVP deadline has passed. Contact the couple directly.");
    let maxSeats = Number(invitation.get("invitedSeats") || 1);
    const attending = rsvp === "Yes" ? Number(request.data?.attendingSeats) : 0;

    const sourceGuestId=optionalText(invitation.get("sourceGuestId"),100);
    let planningGuestRef=null;
    let planningGuest=null;
    if(sourceGuestId && /^[A-Za-z0-9_-]{1,100}$/.test(sourceGuestId)){
      planningGuestRef=db.doc("weddings/main/guests/"+sourceGuestId);
      planningGuest=await tx.get(planningGuestRef);
      if(planningGuest.exists){
        const currentSeats=Number(planningGuest.get("seats"));
        if(Number.isInteger(currentSeats)&&currentSeats>=1&&currentSeats<=30)maxSeats=currentSeats;
      }
    }
    if (rsvp === "Yes" &&
        (!Number.isInteger(attending) || attending < 1 || attending > maxSeats))
      throw new HttpsError("invalid-argument", "Choose 1 to " + maxSeats + " attending.");

    // One guest/family response is stored on the invitation, not per device.
    // A family may submit a later correction from any device with its code.
    tx.update(invitationRef, {
      rsvp,
      confirmedSeats: attending,
      invitedSeats: maxSeats,
      respondedAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    // Keep the linked Planning Studio guest row in sync immediately.
    if(planningGuestRef && planningGuest?.exists){
      tx.update(planningGuestRef,{
        rsvp,
        confirmed:attending,
        updatedAt:FieldValue.serverTimestamp(),
      });
    }
    return { rsvp, confirmedSeats: attending };
  });
  return { saved: true, ...result };
});
