// Camera capture controls load before guest access can dispatch session events.
const WeddingUI=window.WeddingUI;
const mobilePerformance=window.matchMedia("(pointer: coarse)").matches||
  window.matchMedia("(max-width: 820px)").matches;

  const CAMERA_FILTERS = {
    natural: { label:"Natural", group:"Essentials", css:"none", swatch:"linear-gradient(135deg,#d8ccb8,#6b756d)" },
    glow: { label:"Glow", group:"Portrait", css:"brightness(1.08) contrast(.93) saturate(1.04)", swatch:"linear-gradient(135deg,#fff2df,#d7b2a7)" },
    rose: { label:"Rosé", group:"Portrait", css:"sepia(.10) saturate(1.12) hue-rotate(335deg) brightness(1.04)", swatch:"linear-gradient(135deg,#f3d5d1,#b77b82)" },
    soft: { label:"Soft", group:"Portrait", css:"brightness(1.06) contrast(.91) saturate(.95)", swatch:"linear-gradient(135deg,#f4eee7,#bfc5bd)" },
    warm: { label:"Warm", group:"Warm", css:"sepia(.13) saturate(1.13) contrast(1.02) brightness(1.02)", swatch:"linear-gradient(135deg,#e3c08d,#9d6651)" },
    golden: { label:"Golden Hour", group:"Warm", css:"sepia(.22) saturate(1.28) hue-rotate(-8deg) brightness(1.05)", swatch:"linear-gradient(135deg,#f0cf78,#ad6843)" },
    cocoa: { label:"Cocoa", group:"Warm", css:"sepia(.25) saturate(.88) contrast(1.05) brightness(.98)", swatch:"linear-gradient(135deg,#c49a74,#5a4035)" },
    sunset: { label:"Sunset", group:"Warm", css:"sepia(.16) saturate(1.35) hue-rotate(-16deg) contrast(1.04)", swatch:"linear-gradient(135deg,#f7a36e,#a94962)" },
    cinema: { label:"Cinema", group:"Cinematic", css:"contrast(1.13) saturate(.82) brightness(.96)", swatch:"linear-gradient(135deg,#354b4d,#c8aa7a)" },
    teal: { label:"Teal & Gold", group:"Cinematic", css:"saturate(1.12) contrast(1.08) hue-rotate(8deg) sepia(.05)", swatch:"linear-gradient(135deg,#2c7270,#d99c54)" },
    moody: { label:"Moody", group:"Cinematic", css:"brightness(.88) contrast(1.16) saturate(.82)", swatch:"linear-gradient(135deg,#48504f,#181b1a)" },
    night: { label:"Night Pop", group:"Cinematic", css:"brightness(1.05) contrast(1.18) saturate(1.25) hue-rotate(5deg)", swatch:"linear-gradient(135deg,#19274f,#9f4ca4)" },
    film: { label:"Film", group:"Vintage", css:"contrast(1.08) saturate(.83) sepia(.10) brightness(1.01)", swatch:"linear-gradient(135deg,#bca27e,#6d715f)" },
    disposable: { label:"Disposable", group:"Vintage", css:"contrast(1.16) saturate(1.08) sepia(.08) brightness(1.04)", swatch:"linear-gradient(135deg,#d8bb69,#4d6b63)" },
    retro98: { label:"Retro '98", group:"Vintage", css:"sepia(.18) saturate(.76) contrast(1.09) brightness(1.03)", swatch:"linear-gradient(135deg,#d6b18a,#766356)" },
    fade: { label:"Fade", group:"Vintage", css:"contrast(.88) saturate(.78) brightness(1.08) sepia(.06)", swatch:"linear-gradient(135deg,#ded7c9,#8c8e84)" },
    seoul: { label:"Seoul", group:"Cool", css:"brightness(1.06) saturate(.95) hue-rotate(9deg) contrast(.97)", swatch:"linear-gradient(135deg,#dbe8e8,#a6b0c5)" },
    ice: { label:"Ice", group:"Cool", css:"brightness(1.04) saturate(.84) hue-rotate(16deg) contrast(1.04)", swatch:"linear-gradient(135deg,#d9f1ef,#718ca3)" },
    dream: { label:"Dream", group:"Cool", css:"brightness(1.09) contrast(.90) saturate(1.04) hue-rotate(8deg)", swatch:"linear-gradient(135deg,#e1dff1,#b7d8dc)" },
    vivid: { label:"Vivid", group:"Party", css:"saturate(1.45) contrast(1.08) brightness(1.02)", swatch:"linear-gradient(135deg,#ed765f,#5c65d8)" },
    neon: { label:"Neon", group:"Party", css:"saturate(1.65) contrast(1.17) hue-rotate(8deg)", swatch:"linear-gradient(135deg,#45d8cd,#d84fd1)" },
    flashpop: { label:"Flash Pop", group:"Party", css:"brightness(1.12) contrast(1.13) saturate(1.18)", swatch:"linear-gradient(135deg,#fff5d8,#df7676)" },
    bw: { label:"B&W", group:"Mono", css:"grayscale(1) contrast(1.10) brightness(1.02)", swatch:"linear-gradient(135deg,#ededeb,#454545)" },
    noir: { label:"Noir", group:"Mono", css:"grayscale(1) contrast(1.35) brightness(.88)", swatch:"linear-gradient(135deg,#b9b9b9,#171717)" },
    silver: { label:"Silver", group:"Mono", css:"grayscale(1) contrast(.93) brightness(1.09)", swatch:"linear-gradient(135deg,#f2f2f2,#8d9295)" },
  };

  const camera = {
    preview: document.getElementById("camera-preview"),
    session: document.getElementById("camera-session"),
    video: document.getElementById("camera-video"),
    frameGuide: document.getElementById("camera-framing-guide"),
    aspectButtons: [...document.querySelectorAll("[data-camera-aspect]")],
    temperature: document.getElementById("camera-temperature"),
    temperatureValue: document.getElementById("camera-temperature-value"),
    focusControls: document.getElementById("camera-manual-focus-controls"),
    focusDistance: document.getElementById("camera-focus-distance"),
    focusDistanceValue: document.getElementById("camera-focus-distance-value"),
    focusAuto: document.getElementById("camera-focus-auto"),
    settingsHelp: document.getElementById("camera-setting-help"),
    depthOverlay: document.getElementById("camera-depth-overlay"),
    beauty: document.getElementById("camera-beauty"),
    beautyValue: document.getElementById("camera-beauty-value"),
    aperture: document.getElementById("camera-aperture"),
    apertureValue: document.getElementById("camera-aperture-value"),
    canvas: document.getElementById("camera-capture-canvas"),
    flight: document.getElementById("camera-capture-flight"),
    flash: document.getElementById("camera-flash"),
    idle: document.getElementById("camera-idle"),
    start: document.getElementById("start-camera"),
    take: document.getElementById("take-photo"),
    message: document.getElementById("camera-message"),
    quickTools: document.getElementById("camera-quick-tools"),
    railToggle: document.getElementById("camera-rail-toggle"),
    flip: document.getElementById("camera-flip"),
    torch: document.getElementById("camera-torch"),
    timerButton: document.getElementById("camera-timer"),
    timerBadge: document.getElementById("camera-timer-badge"),
    effectsToggle: document.getElementById("camera-effects-toggle"),
    effectsPanel: document.getElementById("camera-effects-panel"),
    effectCategories: document.getElementById("camera-effect-categories"),
    effectsGrid: document.getElementById("camera-effects-grid"),
    gridOverlay: document.getElementById("camera-grid-overlay"),
    countdown: document.getElementById("camera-countdown"),
    focusPoint: document.getElementById("camera-focus-point"),
    exposureHud: document.getElementById("camera-exposure-hud"),
    exposureIndicator: document.getElementById("camera-exposure-indicator"),
    filmTrack: document.getElementById("camera-film-track"),
    filmEmpty: document.getElementById("camera-film-empty"),
    quotaLabel: document.getElementById("camera-session-quota"),
    stream: null,
    track: null,
    capabilities: {},
    supportedConstraints: {},
    facingMode: "environment",
    torchOn: false,
    filter: "natural",
    quality: "high",
    timer: 0,
    gridOn: true,
    photoLimit: 50,
    photosUsed: 0,
    localTaken: 0,
    captureSequence: 0,
    filmScope: "",
    filmRecords: [],
    frames: [],
    capturing: false,
    effectPreviewData: "",
    activeEffectGroup: "Essentials",
    railOpen: false,
    hardwareZoom: false,
    zoomMin: 1,
    zoomMax: 3,
    zoomValue: 1,
    digitalZoom: 1,
    exposureMin: -1,
    exposureMax: 1,
    exposureValue: 0,
    hardwareExposure: false,
    beautyStrength: 0,
    apertureStrength: 0,
    aspectRatio: "4:3",
    temperatureOffset: 0,
    hardwareWhiteBalance: false,
    whiteBalanceModes: [],
    manualFocusAvailable: false,
    focusRange: null,
    pointers: new Map(),
    pinchStartDistance: 0,
    pinchStartZoom: 1,
    dragStartY: 0,
    dragStartExposure: 0,
    gestureMoved: false,
    focusUiTimeout: null,
  };

  // Keep the latest gesture value, never pile up dozens of hardware
  // applyConstraints calls faster than a phone camera track can process them.
  const cameraGestures = {
    zoom: {pending:null, busy:false, timer:null, last:0},
    exposure: {pending:null, busy:false, timer:null, last:0}
  };
  function queueCameraGesture(kind,value) {
    const slot=cameraGestures[kind];
    if (!slot || !camera.stream) return;
    slot.pending=value;
    if (slot.busy || slot.timer!==null) return;
    const delay=Math.max(0,80-(performance.now()-slot.last));
    slot.timer=setTimeout(async()=>{
      slot.timer=null;
      if (!camera.stream) {slot.pending=null;return;}
      const next=slot.pending;
      slot.pending=null;
      slot.busy=true;
      slot.last=performance.now();
      try {
        if (kind==="zoom") await setCameraZoom(next);
        else await setCameraExposure(next);
      } finally {
        slot.busy=false;
        if (slot.pending!==null && camera.stream) queueCameraGesture(kind,slot.pending);
      }
    },delay);
  }

  function clearCameraGestureQueue() {
    for (const slot of Object.values(cameraGestures)) {
      if (slot.timer!==null) clearTimeout(slot.timer);
      slot.timer=null;slot.pending=null;
    }
  }


  function clamp(value,min,max) {
    return Math.min(max,Math.max(min,value));
  }

  function cameraRemaining() {
    return Math.max(0, camera.photoLimit - camera.photosUsed - camera.localTaken);
  }

  function updateCameraQuota() {
    if (camera.quotaLabel) camera.quotaLabel.textContent = cameraRemaining() + " left";
    if (camera.take) camera.take.disabled = camera.capturing || cameraRemaining() <= 0;
  }

  function isFilmVertical() {
    // Fixed portrait film strip regardless of device orientation.
    return false;
  }

  function maxVisibleFilmFrames(sampleSize = 36) {
    if (!camera.filmTrack || !camera.filmEmpty) return 3;
    const vertical = isFilmVertical();
    const available = (vertical ? camera.filmTrack.clientHeight : camera.filmTrack.clientWidth) || 180;
    const emptySize = vertical ? camera.filmEmpty.offsetHeight : camera.filmEmpty.offsetWidth;
    return Math.max(1, Math.floor((available - (emptySize || 34) - 4) / (sampleSize + 4)));
  }

  function clearFilm() {
    for (const frame of camera.frames) {
      if (frame.url) URL.revokeObjectURL(frame.url);
      frame.node?.remove();
    }
    camera.frames = [];
    camera.filmTrack?.querySelectorAll(".camera-film-frame").forEach(node => node.remove());
  }

  function addHistoryFrame(number) {
    if (!camera.filmTrack || !camera.filmEmpty) return;
    const frame = document.createElement("div");
    frame.className = "camera-film-frame is-history";
    frame.setAttribute("aria-hidden","true");
    const count = document.createElement("span");
    count.textContent = String(number).padStart(2,"0");
    frame.appendChild(count);
    camera.filmTrack.insertBefore(frame,camera.filmEmpty);
    camera.frames.push({ url:null,node:frame,history:true });
  }

  // Small previews only: no original photographs, invitation codes or tokens
  // are stored here. Session storage survives refresh but not a closed tab.
  const FILM_PREVIEW_KEY = "wedding:film-previews:v1";
  function persistFilmPreviews() {
    if (!camera.filmScope) return;
    try {
      sessionStorage.setItem(FILM_PREVIEW_KEY,JSON.stringify({
        scope:camera.filmScope,records:camera.filmRecords.slice(-50)
      }));
    } catch {}
  }
  function restoreFilmPreviews(scope,used) {
    if (!scope) return [];
    try {
      const saved=JSON.parse(sessionStorage.getItem(FILM_PREVIEW_KEY)||"null");
      if (saved?.scope!==scope || !Array.isArray(saved.records)) return [];
      return saved.records.slice(-50).filter(record =>
        Number.isInteger(record.sequence) && record.sequence>0 &&
        typeof record.url==="string" && record.url.startsWith("data:image/jpeg;base64,") &&
        record.url.length<100000 && ["portrait","landscape"].includes(record.orientation)
      ).map(record=>{
        if(record.state==="saved" && Number.isInteger(record.number) && record.number>0 && record.number<=used)
          return {...record,progress:100};
        return {...record,state:record.state==="failed"?"failed":"interrupted",progress:0};
      });
    } catch {return [];}
  }
  function paintFilmFrame(record) {
    const frame=camera.frames.find(item=>item.localSequence===record.sequence)?.node;
    if(!frame)return;
    const state=record.state;
    frame.classList.toggle("is-uploaded",state==="saved");
    frame.classList.toggle("is-upload-failed",state==="failed");
    frame.classList.toggle("is-upload-interrupted",state==="interrupted");
    frame.classList.toggle("is-upload-pending",state==="pending");
    frame.style.setProperty("--film-reveal",Math.max(0,Math.min(100,Number(record.progress)||0))+"%");
    const labels={pending:"Saving photograph",saved:"Photograph saved",failed:"Upload failed",interrupted:"Upload not confirmed after refresh"};
    frame.title=labels[state]||"Photograph";
    frame.setAttribute("aria-label",frame.title+" "+String(record.number||record.sequence));
    if(state==="saved") frame.querySelector("span")?.replaceChildren(document.createTextNode(String(record.number).padStart(2,"0")));
  }
  function hydrateFilmHistory(used,records) {
    clearFilm();
    const count=Math.max(0,Number(used||0));
    const confirmed=new Set(records.filter(record=>record.state==="saved").map(record=>record.number));
    for(let n=Math.max(1,count-49);n<=count;n+=1)if(!confirmed.has(n))addHistoryFrame(n);
    for(const record of records) {
      addFilmFrame({url:record.url,orientation:record.orientation},record.number||record.sequence,record.sequence,{restoring:true});
      paintFilmFrame(record);
    }
    requestAnimationFrame(trimFilmFrames);
  }
  function configureCameraSession(detail = {}) {
    camera.photoLimit=Math.max(1,Number(detail.photoLimit||50));
    camera.photosUsed=Math.max(0,Number(detail.photosUsed||0));
    camera.localTaken=0;
    camera.filmScope=String(detail.filmScope||"");
    camera.filmRecords=restoreFilmPreviews(camera.filmScope,camera.photosUsed);
    camera.captureSequence=Math.max(0,...camera.filmRecords.map(record=>record.sequence));
    hydrateFilmHistory(camera.photosUsed,camera.filmRecords);
    persistFilmPreviews();
    updateCameraQuota();
  }

  function combinedPreviewFilter({preview=false}={}) {
    const base = CAMERA_FILTERS[camera.filter]?.css || "none";
    const exposure = camera.hardwareExposure ? 0 : camera.exposureValue;
    const beauty = camera.beautyStrength / 100;
    const brightness = 1 + exposure * .14 + beauty * .025;
    // This is whole-frame softening, not facial recognition or skin reconstruction.
    const softenBlur = preview && mobilePerformance ? "" :
      " blur(" + (beauty * .65).toFixed(2) + "px)";
    const softening = beauty ? " contrast(" + (1 - beauty * .055).toFixed(3) +
      ") saturate(" + (1 + beauty * .035).toFixed(3) + ")" + softenBlur : "";
    const white = camera.hardwareWhiteBalance ? "" :
      camera.temperatureOffset < 0
        ? " sepia(" + (-camera.temperatureOffset * .002).toFixed(3) + ") saturate(" +
          (1 + -camera.temperatureOffset * .001).toFixed(3) + ")"
        : camera.temperatureOffset > 0
          ? " hue-rotate(" + (camera.temperatureOffset * .12).toFixed(1) +
            "deg) saturate(" + (1 - camera.temperatureOffset * .0005).toFixed(3) + ")"
          : "";
    // The default natural preview must use filter:none. Even a visually
    // neutral brightness(1) creates a costly filtered video layer on phones.
    const luminance=Math.abs(brightness-1)<.001 ? "" :
      "brightness(" + brightness.toFixed(3) + ")";
    return [base === "none" ? "" : base,luminance,softening.trim(),white.trim()]
      .filter(Boolean).join(" ") || "none";
  }

  function updateVideoPresentation() {
    if (!camera.video) return;
    if (camera.frameGuide) camera.frameGuide.hidden = !camera.stream;
    // Avoid redundant video style writes on every pinch/exposure event.
    const filter=combinedPreviewFilter({preview:true});
    if (camera.video.style.filter!==filter) camera.video.style.filter=filter;
    const zoom = camera.hardwareZoom ? 1 : camera.digitalZoom;
    const mirror = camera.facingMode === "user" ? " scaleX(-1)" : "";
    const transform="scale(" + zoom.toFixed(3) + ")" + mirror;
    if (camera.video.style.transform!==transform) camera.video.style.transform=transform;
    if (camera.depthOverlay) {
      const depth = camera.apertureStrength / 100;
      camera.depthOverlay.hidden = !camera.stream || depth === 0;
      camera.depthOverlay.style.setProperty("--depth-blur", (depth * 12).toFixed(1) + "px");
    }
  }

  function isCameraLandscape() {
    // Web browsers cannot reliably force OS portrait orientation, but this
    // camera never switches to its old landscape or manually rotated layout.
    return false;
  }

  function updateCameraFrameGuide() {
    const frame = camera.frameGuide;
    const stage = camera.preview;
    if (!frame || !stage || camera.session?.hidden) return;
    // clientWidth/clientHeight stay in local camera coordinates even when the
    // full interface has been CSS-rotated for a rotation-locked phone.
    const width=stage.clientWidth, height=stage.clientHeight;
    if (!width || !height) return;
    const base = {"4:3":4/3,"1:1":1,"16:9":16/9}[camera.aspectRatio] || 4/3;
    const ratio = isCameraLandscape() ? base : 1/base;
    const w = Math.min(width*.94,height*.94*ratio);
    frame.style.width = Math.round(w) + "px";
    const h = w/ratio;
    frame.style.height = Math.round(h) + "px";
    frame.dataset.aspect = camera.aspectRatio;
    // The actual video viewport matches the JPEG crop, avoiding a misleading
    // full-screen preview with a different field of view from the saved image.
    if (camera.video) {
      camera.video.style.position = "absolute";
      camera.video.style.left = Math.round((width-w)/2) + "px";
      camera.video.style.top = Math.round((height-h)/2) + "px";
      camera.video.style.width = Math.round(w) + "px";
      camera.video.style.height = Math.round(h) + "px";
    }
    if (camera.depthOverlay) {
      camera.depthOverlay.style.left = Math.round((width-w)/2) + "px";
      camera.depthOverlay.style.top = Math.round((height-h)/2) + "px";
      camera.depthOverlay.style.width = Math.round(w) + "px";
      camera.depthOverlay.style.height = Math.round(h) + "px";
      camera.depthOverlay.style.right = "auto";
      camera.depthOverlay.style.bottom = "auto";
    }
  }

  function updateCameraOrientation() {
    camera.session?.classList.remove("is-landscape","is-manual-landscape");
    document.body.classList.remove("camera-landscape");
    // Still recompute the frame when the browser resizes.
    requestAnimationFrame(updateCameraFrameGuide);
  }

  function selectCameraAspect(aspect) {
    if (!["4:3","1:1","16:9"].includes(aspect)) return;
    camera.aspectRatio = aspect;
    camera.aspectButtons.forEach(button=>{
      const selected = button.dataset.cameraAspect === aspect;
      button.classList.toggle("active",selected);
      button.setAttribute("aria-pressed",String(selected));
    });
    updateCameraFrameGuide();
    if (camera.message) camera.message.textContent = aspect + " photo framing selected.";
  }

  function setPortraitEffect(kind, strength) {
    const value = clamp(Number(strength) || 0, 0, 100);
    if (kind === "beauty") {
      camera.beautyStrength = value;
      if (camera.beautyValue) camera.beautyValue.textContent = value ? value + "%" : "Off";
    } else if (kind === "aperture") {
      camera.apertureStrength = value;
      if (camera.apertureValue) camera.apertureValue.textContent = value ? value + "%" : "Off";
    }
    updateVideoPresentation();
  }

  function closeCameraSheet() {
    if (camera.effectsPanel) camera.effectsPanel.hidden = true;
    camera.effectsToggle?.setAttribute("aria-expanded","false");
  }

  function setRail(open) {
    camera.railOpen=Boolean(open);
    camera.quickTools?.classList.toggle("is-open",camera.railOpen);
    camera.railToggle?.classList.toggle("is-open",camera.railOpen);
    camera.railToggle?.setAttribute("aria-expanded",String(camera.railOpen));
    camera.railToggle?.setAttribute("aria-label",camera.railOpen ? "Hide camera tools" : "Show camera tools");
    const icon=camera.railToggle?.querySelector("span");
    if (icon) icon.textContent=camera.railOpen ? "×" : "‹";
    if (!camera.railOpen) closeCameraSheet();
  }

  function dismissCameraPanelsOnOutsidePointer(event) {
    if (!camera.session || camera.session.hidden) return;
    if (!camera.railOpen && camera.effectsPanel?.hidden !== false) return;
    const target=event.target;
    if (target instanceof Element && (
      camera.railToggle?.contains(target) ||
      camera.quickTools?.contains(target) ||
      camera.effectsPanel?.contains(target)
    )) return;
    setRail(false);
  }

  function stopStream({ hideControls = true } = {}) {
    if (camera.stream) {
      camera.stream.getTracks().forEach(track => track.stop());
      camera.stream = null;
    }
    camera.track = null;
    camera.capabilities = {};
    camera.torchOn = false;
    camera.hardwareZoom = false;
    camera.hardwareExposure = false;
    camera.hardwareWhiteBalance = false;
    camera.manualFocusAvailable = false;
    camera.focusRange = null;
    if (camera.focusControls) camera.focusControls.hidden = true;
    camera.zoomValue = 1;
    camera.digitalZoom = 1;
    camera.exposureValue = 0;
    camera.pointers.clear();
    clearCameraGestureQueue();
    if (camera.focusUiTimeout) clearTimeout(camera.focusUiTimeout);
    camera.focusUiTimeout=null;
    if (camera.focusPoint) camera.focusPoint.hidden=true;
    if (camera.exposureHud) camera.exposureHud.hidden=true;
    if (camera.video) {
      camera.video.pause();
      camera.video.srcObject = null;
      camera.video.hidden = true;
      camera.video.style.transform = "";
      camera.video.style.filter = "";
      camera.video.style.position = "";
      camera.video.style.left = "";
      camera.video.style.top = "";
      camera.video.style.width = "";
      camera.video.style.height = "";
    }
    if (camera.frameGuide) camera.frameGuide.hidden = true;
    if (camera.depthOverlay) camera.depthOverlay.hidden = true;
    if (camera.torch) {
      camera.torch.classList.remove("active");
      camera.torch.hidden = true;
    }
    if (hideControls) {
      if (camera.quickTools) camera.quickTools.hidden = true;
      if (camera.railToggle) camera.railToggle.hidden = true;
      setRail(false);
      closeCameraSheet();
    }
  }

  function resetCamera() {
    stopStream();
    clearFilm();
    camera.filmScope="";
    camera.filmRecords=[];
    camera.localTaken = 0;
    camera.filter = "natural";
    camera.timer = 0;
    camera.aspectRatio = "4:3";
    selectCameraAspect("4:3");
    camera.temperatureOffset = 0;
    if (camera.temperature) camera.temperature.value = "0";
    if (camera.temperatureValue) camera.temperatureValue.textContent = "Auto";
    if (camera.focusControls) camera.focusControls.hidden = true;
    updateCameraOrientation();
    if (camera.beauty) camera.beauty.value = "0";
    if (camera.aperture) camera.aperture.value = "0";
    setPortraitEffect("beauty",0);
    setPortraitEffect("aperture",0);
    camera.gridOn = true;
    camera.capturing = false;
    camera.effectPreviewData = "";
    if (camera.gridOverlay) camera.gridOverlay.hidden = true;
    if (camera.countdown) camera.countdown.hidden = true;
    if (camera.focusUiTimeout) clearTimeout(camera.focusUiTimeout);
    camera.focusUiTimeout=null;
    if (camera.focusPoint) camera.focusPoint.hidden = true;
    if (camera.exposureHud) camera.exposureHud.hidden = true;
    if (camera.idle) camera.idle.hidden = false;
    if (camera.start) {
      camera.start.hidden = false;
      camera.start.disabled = false;
    }
    if (camera.take) {
      camera.take.hidden = true;
      camera.take.disabled = false;
    }
    if (camera.timerBadge) camera.timerBadge.textContent = "Off";
    if (camera.flight) {
      camera.flight.hidden = true;
      camera.flight.style.backgroundImage = "";
    }
    if (camera.flash) camera.flash.hidden = true;
    updateCameraQuota();
    if (camera.message) camera.message.textContent =
      "Your invitation has been verified. Open the camera when you're ready.";
  }

  function cameraConstraints() {
    // A 2.5K 60-fps live stream is expensive on mobile, especially while
    // the browser composites filters and the rest of the website.
    return {
      video: {
        facingMode: { ideal: camera.facingMode },
        width: { ideal: mobilePerformance ? 1280 : 1920 },
        height: { ideal: mobilePerformance ? 960 : 1440 },
        frameRate: { ideal: mobilePerformance ? 24 : 30, max: 30 },
      },
      audio:false,
    };
  }

  async function configureTrackCapabilities() {
    const track = camera.track;
    if (!track) return;
    camera.supportedConstraints = navigator.mediaDevices?.getSupportedConstraints?.() || {};
    camera.capabilities = typeof track.getCapabilities === "function" ? track.getCapabilities() : {};
    const settings = typeof track.getSettings === "function" ? track.getSettings() : {};

    if (camera.torch) {
      const supported = Boolean(camera.capabilities.torch);
      camera.torch.hidden = !supported;
      camera.torch.disabled = !supported;
    }

    const zoom = camera.capabilities.zoom;
    camera.hardwareZoom = Boolean(zoom && Number.isFinite(zoom.min) && Number.isFinite(zoom.max));
    if (camera.hardwareZoom) {
      camera.zoomMin = zoom.min;
      camera.zoomMax = zoom.max;
      camera.zoomValue = clamp(Number(settings.zoom || zoom.min || 1),camera.zoomMin,camera.zoomMax);
      camera.digitalZoom = 1;
    } else {
      camera.zoomMin = 1;
      camera.zoomMax = 3;
      camera.zoomValue = 1;
      camera.digitalZoom = 1;
    }

    const exposure = camera.capabilities.exposureCompensation;
    camera.hardwareExposure = Boolean(exposure && Number.isFinite(exposure.min) && Number.isFinite(exposure.max));
    if (camera.hardwareExposure) {
      camera.exposureMin = exposure.min;
      camera.exposureMax = exposure.max;
      camera.exposureValue = clamp(Number(settings.exposureCompensation || 0),camera.exposureMin,camera.exposureMax);
    } else {
      camera.exposureMin = -1;
      camera.exposureMax = 1;
      camera.exposureValue = 0;
    }

    const modes = Array.isArray(camera.capabilities.focusMode) ? camera.capabilities.focusMode : [];
    const focus = camera.capabilities.focusDistance;
    camera.focusRange = focus && Number.isFinite(focus.min) && Number.isFinite(focus.max) &&
      focus.max > focus.min && modes.includes("manual") ? focus : null;
    camera.manualFocusAvailable = Boolean(camera.focusRange);
    if (camera.focusControls) camera.focusControls.hidden = !camera.manualFocusAvailable;
    if (camera.settingsHelp) camera.settingsHelp.textContent = camera.manualFocusAvailable
      ? "Manual lens focus is available. Tap the image to focus on supported phones."
      : "Tap to focus where supported. White balance uses a software color adjustment.";
    if (modes.includes("continuous")) {
      try { await track.applyConstraints({ advanced:[{ focusMode:"continuous" }] }); } catch {}
    }
    updateVideoPresentation();
  }

  function setCameraTemperature(value) {
    camera.temperatureOffset = clamp(Number(value)||0,-100,100);
    const offset = camera.temperatureOffset;
    if (camera.temperatureValue) camera.temperatureValue.textContent =
      offset === 0 ? "Neutral" : Math.abs(offset) + (offset < 0 ? "% warm" : "% cool");
    // Software color-temperature simulation, independent of camera hardware support.
    updateVideoPresentation();
  }

  async function setManualFocus(value) {
    const track = camera.track, range = camera.focusRange;
    if (!track || !range || !camera.manualFocusAvailable) return;
    const pct = clamp(Number(value)||0,0,100);
    try {
      await track.applyConstraints({ advanced:[{
        focusMode:"manual", focusDistance:range.min+(range.max-range.min)*pct/100
      }] });
      if (camera.focusDistanceValue) camera.focusDistanceValue.textContent = pct+"%";
    } catch(error) {
      console.warn("Manual lens focus rejected:",error);
      camera.manualFocusAvailable = false;
      if (camera.focusControls) camera.focusControls.hidden = true;
      if (camera.message) camera.message.textContent = "Use tap to focus on this camera.";
    }
  }

  async function resetAutoFocus() {
    const modes = Array.isArray(camera.capabilities.focusMode) ? camera.capabilities.focusMode : [];
    const mode = modes.includes("continuous") ? "continuous" :
      modes.includes("single-shot") ? "single-shot" : null;
    if (!mode || !camera.track) return;
    try {
      await camera.track.applyConstraints({ advanced:[{focusMode:mode}] });
      if (camera.focusDistanceValue) camera.focusDistanceValue.textContent = "Auto";
    } catch {}
  }

  async function setCameraZoom(value) {
    const next = clamp(value,camera.zoomMin,camera.zoomMax);
    camera.zoomValue = next;
    if (camera.hardwareZoom && camera.track) {
      try {
        await camera.track.applyConstraints({ advanced:[{ zoom:next }] });
      } catch {
        camera.hardwareZoom = false;
        camera.zoomMin = 1;
        camera.zoomMax = 3;
        camera.digitalZoom = clamp(next,1,3);
      }
    } else {
      camera.digitalZoom = clamp(next,1,3);
    }
    updateVideoPresentation();
  }

  async function setCameraExposure(value) {
    const next = clamp(value,camera.exposureMin,camera.exposureMax);
    camera.exposureValue = next;
    if (camera.hardwareExposure && camera.track) {
      try {
        await camera.track.applyConstraints({ advanced:[{ exposureCompensation:next }] });
      } catch {
        camera.hardwareExposure = false;
        camera.exposureMin = -1;
        camera.exposureMax = 1;
        camera.exposureValue = clamp(next,-1,1);
      }
    }
    updateVideoPresentation();
    const span = camera.exposureMax-camera.exposureMin || 1;
    const pct = (camera.exposureValue-camera.exposureMin)/span;
    if (camera.exposureIndicator) camera.exposureIndicator.style.top = (100-pct*100).toFixed(1)+"%";
  }

  function localCameraPoint(clientX,clientY,element) {
    const rect=element.getBoundingClientRect();
    return {x:clamp(clientX-rect.left,0,element.clientWidth),
      y:clamp(clientY-rect.top,0,element.clientHeight)};
  }

  function showFocusUi(clientX,clientY) {
    if (!camera.preview || !camera.focusPoint || !camera.exposureHud) return;
    const {x:rawX,y:rawY}=localCameraPoint(clientX,clientY,camera.preview);
    const width=camera.preview.clientWidth,height=camera.preview.clientHeight;
    const x=clamp(rawX,18,Math.max(18,width-18));
    const y=clamp(rawY,18,Math.max(18,height-18));
    camera.focusPoint.hidden = false;
    camera.focusPoint.style.left = x+"px";
    camera.focusPoint.style.top = y+"px";
    camera.focusPoint.classList.remove("pulse");
    void camera.focusPoint.offsetWidth;
    camera.focusPoint.classList.add("pulse");
    camera.exposureHud.hidden = false;
    camera.exposureHud.style.left = clamp(x+34,24,Math.max(24,width-34))+"px";
    camera.exposureHud.style.top = clamp(y-46,40,Math.max(40,height-120))+"px";
    if (camera.focusUiTimeout) clearTimeout(camera.focusUiTimeout);
    camera.focusUiTimeout=setTimeout(()=>{
      if (camera.focusPoint) camera.focusPoint.hidden=true;
      if (camera.exposureHud) camera.exposureHud.hidden=true;
      camera.focusUiTimeout=null;
    },2600);
  }

  async function focusAt(clientX,clientY) {
    if (!camera.preview || !camera.track || !camera.video) return;
    showFocusUi(clientX,clientY);
    const video=camera.video;
    const p=localCameraPoint(clientX,clientY,video);
    let nx=clamp(p.x/Math.max(1,video.clientWidth),0,1);
    const ny=clamp(p.y/Math.max(1,video.clientHeight),0,1);
    if (camera.facingMode === "user") nx=1-nx;
    const geo=captureGeometry(video);
    const point = {
      x:Math.round(geo.sx + nx*geo.sw),
      y:Math.round(geo.sy + ny*geo.sh),
    };
    const focusModes = Array.isArray(camera.capabilities.focusMode) ? camera.capabilities.focusMode : [];
    if (camera.supportedConstraints.pointsOfInterest && focusModes.includes("single-shot")) {
      try {
        await camera.track.applyConstraints({
          advanced:[{ pointsOfInterest:[point],focusMode:"single-shot" }]
        });
        setTimeout(() => {
          if (camera.track && focusModes.includes("continuous")) {
            camera.track.applyConstraints({ advanced:[{ focusMode:"continuous" }] }).catch(()=>{});
          }
        },900);
      } catch {}
    }
  }

  function pointerDistance(values) {
    if (values.length<2) return 0;
    return Math.hypot(values[0].x-values[1].x,values[0].y-values[1].y);
  }

  function setupCameraGestures() {
    if (!camera.preview) return;
    camera.preview.addEventListener("pointerdown",event => {
      if (!camera.stream || event.target.closest("button,.camera-sheet")) return;
      camera.preview.setPointerCapture?.(event.pointerId);
      camera.pointers.set(event.pointerId,{x:event.clientX,y:event.clientY,startX:event.clientX,startY:event.clientY});
      camera.gestureMoved = false;
      if (camera.pointers.size===1) {
        camera.dragStartY = event.clientY;
        camera.dragStartExposure = camera.exposureValue;
        showFocusUi(event.clientX,event.clientY);
      } else if (camera.pointers.size===2) {
        const values=[...camera.pointers.values()];
        camera.pinchStartDistance = pointerDistance(values);
        camera.pinchStartZoom = camera.hardwareZoom ? camera.zoomValue : camera.digitalZoom;
        if (camera.exposureHud) camera.exposureHud.hidden = true;
      }
    });

    camera.preview.addEventListener("pointermove",event => {
      const pointer=camera.pointers.get(event.pointerId);
      if (!pointer || !camera.stream) return;
      pointer.x=event.clientX; pointer.y=event.clientY;
      camera.pointers.set(event.pointerId,pointer);

      if (camera.pointers.size>=2) {
        const values=[...camera.pointers.values()].slice(0,2);
        const distance=pointerDistance(values);
        if (camera.pinchStartDistance>0) {
          camera.gestureMoved=true;
          queueCameraGesture("zoom",camera.pinchStartZoom*(distance/camera.pinchStartDistance));
        }
        return;
      }

      const dy=event.clientY-camera.dragStartY;
      if (Math.abs(dy)>8) {
        camera.gestureMoved=true;
        const span=camera.exposureMax-camera.exposureMin || 2;
        const next=camera.dragStartExposure-(dy/Math.max(140,camera.preview.clientHeight*.45))*span;
        queueCameraGesture("exposure",next);
      }
    });

    const finishPointer=event => {
      const pointer=camera.pointers.get(event.pointerId);
      const wasSingle=camera.pointers.size===1;
      camera.pointers.delete(event.pointerId);
      if (wasSingle && pointer && !camera.gestureMoved) focusAt(event.clientX,event.clientY);
      if (camera.pointers.size<2) camera.pinchStartDistance=0;
    };
    camera.preview.addEventListener("pointerup",finishPointer);
    camera.preview.addEventListener("pointercancel",finishPointer);
  }

  async function startCamera({ restarting=false }={}) {
    stopStream({ hideControls:false });
    camera.message.textContent = restarting ? "Switching camera…" : "Requesting permission to use your camera…";
    camera.start.disabled=true;
    const cameraLoader = WeddingUI.begin(
      restarting ? "Switching camera…" : "Opening wedding camera…",
      restarting ? "Selecting the other lens." : "Your browser may ask for camera permission.",
      { blocking: false, delay: 180 }
    );
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      WeddingUI.end(cameraLoader);
      camera.message.textContent="Camera unavailable. Try opening your invitation in Chrome or Safari.";
      camera.start.disabled=false;
      return;
    }
    try {
      const stream=await navigator.mediaDevices.getUserMedia(cameraConstraints());
      camera.stream=stream;
      camera.track=stream.getVideoTracks()[0]||null;
      camera.video.srcObject=stream;
      camera.video.hidden=false;
      camera.idle.hidden=true;
      await camera.video.play();
      await configureTrackCapabilities();
      if (camera.gridOverlay) camera.gridOverlay.hidden=false;
      camera.message.textContent="Tap to focus · slide up/down for exposure · pinch to zoom";
      camera.start.hidden=true;
      camera.take.hidden=false;
      camera.quickTools.hidden=false;
      camera.railToggle.hidden=false;
      setRail(false);
      updateCameraOrientation();
      requestAnimationFrame(updateCameraFrameGuide);
      updateCameraQuota();
    } catch(error) {
      stopStream();
      const name=error&&error.name;
      camera.message.textContent =
        name==="NotAllowedError"||name==="PermissionDeniedError"
          ? "Camera access was denied. Allow camera permission in your browser settings."
          : name==="NotFoundError"
            ? "No camera was detected on this device."
            : "The camera could not start. Another app may be using it.";
    } finally {
      WeddingUI.end(cameraLoader);
      camera.start.disabled=false;
    }
  }

  async function switchCamera() {
    if (camera.capturing) return;
    camera.facingMode=camera.facingMode==="environment"?"user":"environment";
    await startCamera({restarting:true});
  }

  async function toggleTorch() {
    if (!camera.track || camera.torch.hidden) return;
    camera.torchOn=!camera.torchOn;
    try {
      await camera.track.applyConstraints({ advanced:[{torch:camera.torchOn}] });
      camera.torch.classList.toggle("active",camera.torchOn);
    } catch {
      camera.torchOn=false;
      camera.torch.classList.remove("active");
      camera.message.textContent="This phone couldn't switch the camera light.";
    }
  }

  function cycleTimer() {
    camera.timer=camera.timer===0?3:camera.timer===3?10:0;
    if (camera.timerBadge) camera.timerBadge.textContent=camera.timer?camera.timer+"s":"Off";
    camera.timerButton?.classList.toggle("active",camera.timer>0);
    camera.message.textContent=camera.timer?camera.timer+" second self timer":"Self timer off";
  }

  function openCameraSheet() {
    if (camera.effectsPanel) camera.effectsPanel.hidden=false;
    camera.effectsToggle?.setAttribute("aria-expanded","true");
    refreshEffectPreviews();
  }

  function selectFilter(name) {
    if (!CAMERA_FILTERS[name]) return;
    camera.filter=name;
    camera.filterButtons.forEach(button =>
      button.classList.toggle("active",button.dataset.filter===name)
    );
    updateVideoPresentation();
    if (camera.stream) camera.message.textContent=CAMERA_FILTERS[name].label+" look selected";
  }

  function refreshEffectPreviews() {
    if (mobilePerformance || !camera.video || !camera.video.videoWidth ||
        !camera.video.videoHeight) return;
    try {
      const canvas=document.createElement("canvas");
      const size=120;
      canvas.width=size;canvas.height=size;
      const context=canvas.getContext("2d");
      if (!context) return;
      const vw=camera.video.videoWidth,vh=camera.video.videoHeight,side=Math.min(vw,vh);
      const sx=(vw-side)/2,sy=(vh-side)/2;
      if (camera.facingMode==="user") { context.translate(size,0);context.scale(-1,1); }
      context.drawImage(camera.video,sx,sy,side,side,0,0,size,size);
      camera.effectPreviewData=canvas.toDataURL("image/jpeg",.66);
      camera.effectsGrid?.querySelectorAll(".camera-effect-preview").forEach(preview => {
        preview.style.backgroundImage='url("'+camera.effectPreviewData+'")';
        const filter=preview.closest(".camera-effect")?.dataset.filter;
        if (filter&&CAMERA_FILTERS[filter]) preview.style.filter=CAMERA_FILTERS[filter].css;
      });
    } catch {}
  }

  function renderEffectCatalog() {
    if (!camera.effectCategories || !camera.effectsGrid) return;
    const groups=[...new Set(Object.values(CAMERA_FILTERS).map(item=>item.group))];
    camera.effectCategories.replaceChildren();
    camera.effectsGrid.replaceChildren();
    const renderGroup=group => {
      camera.activeEffectGroup=group;
      camera.effectsGrid.replaceChildren();
      const entries=Object.entries(CAMERA_FILTERS).filter(([,item])=>item.group===group);
      for (const [key,item] of entries) {
        const button=document.createElement("button");
        button.type="button";
        button.className="camera-effect";
        button.dataset.filter=key;
        const previewStyle=camera.effectPreviewData
          ? 'background-image:url(&quot;'+camera.effectPreviewData+'&quot;);filter:'+item.css
          : 'background:'+item.swatch;
        button.innerHTML='<span class="camera-effect-preview" style="'+previewStyle+'"></span><strong>'+item.label+'</strong>';
        button.addEventListener("click",()=>selectFilter(key));
        camera.effectsGrid.appendChild(button);
      }
      camera.filterButtons=[...camera.effectsGrid.querySelectorAll(".camera-effect")];
      camera.filterButtons.forEach(button =>
        button.classList.toggle("active",button.dataset.filter===camera.filter)
      );
    };
    groups.forEach((group,index)=>{
      const tab=document.createElement("button");
      tab.type="button";
      tab.className="camera-effect-category"+(index===0?" active":"");
      tab.textContent=group;
      tab.addEventListener("click",()=>{
        camera.effectCategories.querySelectorAll(".camera-effect-category").forEach(node =>
          node.classList.toggle("active",node===tab)
        );
        renderGroup(group);
      });
      camera.effectCategories.appendChild(tab);
    });
    renderGroup(groups[0]);
  }

  async function runCaptureTimer() {
    if (!camera.timer || !camera.countdown) return true;
    camera.countdown.hidden=false;
    for (let remaining=camera.timer;remaining>0;remaining-=1) {
      camera.countdown.textContent=String(remaining);
      camera.countdown.classList.remove("tick");
      void camera.countdown.offsetWidth;
      camera.countdown.classList.add("tick");
      navigator.vibrate?.(remaining===1?45:12);
      await new Promise(resolve=>setTimeout(resolve,1000));
      if (!camera.stream) { camera.countdown.hidden=true;return false; }
    }
    camera.countdown.hidden=true;
    return true;
  }

  function flashCamera() {
    if (!camera.flash) return;
    camera.flash.hidden=false;
    camera.flash.classList.remove("fire");
    void camera.flash.offsetWidth;
    camera.flash.classList.add("fire");
    camera.flash.addEventListener("animationend",()=>{
      camera.flash.hidden=true;
      camera.flash.classList.remove("fire");
    },{once:true});
  }

  function captureGeometry(video) {
    const landscape=isCameraLandscape();
    const base = {"4:3":4/3,"1:1":1,"16:9":16/9}[camera.aspectRatio] || 4/3;
    const ratio=landscape?base:1/base;
    const vw=video.videoWidth,vh=video.videoHeight;
    let sx=0,sy=0,sw=vw,sh=vh;
    const sourceRatio=vw/vh;
    if (sourceRatio>ratio) { sw=vh*ratio;sx=(vw-sw)/2; }
    else { sh=vw/ratio;sy=(vh-sh)/2; }

    const digital=camera.hardwareZoom?1:camera.digitalZoom;
    if (digital>1) {
      const zoomW=sw/digital,zoomH=sh/digital;
      sx+=(sw-zoomW)/2; sy+=(sh-zoomH)/2; sw=zoomW;sh=zoomH;
    }

    const scale=Math.min(1,2400/Math.max(sw,sh));
    const width=Math.max(1,Math.round(sw*scale));
    const height=Math.max(1,Math.round(sh*scale));
    return {sx,sy,sw,sh,width,height,orientation:landscape?"landscape":"portrait"};
  }

  let weddingWatermarkDate="12.23.27";
  function updateWatermarkDate(value){
    if (/^20\d{2}-\d{2}-\d{2}$/.test(value || "")) {
      weddingWatermarkDate=value.slice(5,7)+"."+value.slice(8,10)+"."+value.slice(2,4);
    }
  }
  updateWatermarkDate(window.WEDDING_PUBLIC_DETAILS?.date);
  document.addEventListener("wedding:public-details",event=>updateWatermarkDate(event.detail?.date));
  function drawWatermark(context,canvas) {
    const pad=Math.max(18,canvas.width*.022);
    const fontSize=Math.max(18,canvas.width*.022);
    context.save();
    context.textAlign="right";
    context.textBaseline="bottom";
    context.shadowColor="rgba(0,0,0,.35)";
    context.shadowBlur=Math.max(3,fontSize*.25);
    context.fillStyle="rgba(255,248,238,.62)";
    context.font="italic "+fontSize+"px Georgia,serif";
    context.fillText("A&J · "+weddingWatermarkDate,canvas.width-pad,canvas.height-pad);
    context.restore();
  }

  function renderCaptureCanvas(video,{look=true,watermark=false}={}) {
    const geometry=captureGeometry(video);
    const canvas=document.createElement("canvas");
    canvas.width=geometry.width;canvas.height=geometry.height;
    const context=canvas.getContext("2d");
    if (!context) return {canvas:null,orientation:geometry.orientation};

    const drawFrame = target => {
      target.save();
      if (camera.facingMode === "user") {
        target.translate(canvas.width,0);
        target.scale(-1,1);
      }
      target.drawImage(video,geometry.sx,geometry.sy,geometry.sw,geometry.sh,0,0,canvas.width,canvas.height);
      target.restore();
    };
    const depth = look ? camera.apertureStrength / 100 : 0;
    if (depth && "filter" in context) {
      // A center-focus approximation, not optical depth-of-field or subject segmentation.
      context.save();
      context.filter = combinedPreviewFilter() + " blur(" + (depth * 12).toFixed(1) + "px)";
      drawFrame(context);
      context.restore();
      // Feather the sharp central area instead of clipping at a hard ellipse.
      const sharp=document.createElement("canvas");
      sharp.width=canvas.width; sharp.height=canvas.height;
      const mask=document.createElement("canvas");
      mask.width=canvas.width; mask.height=canvas.height;
      const foreground=sharp.getContext("2d"), matte=mask.getContext("2d");
      if (foreground && matte) {
        foreground.filter=combinedPreviewFilter();
        drawFrame(foreground);
        matte.save();
        matte.translate(canvas.width/2,canvas.height/2);
        matte.scale(canvas.width*.43,canvas.height*.48);
        const fade=matte.createRadialGradient(0,0,0,0,0,1);
        fade.addColorStop(0,"rgba(0,0,0,1)");
        fade.addColorStop(.48,"rgba(0,0,0,1)");
        fade.addColorStop(1,"rgba(0,0,0,0)");
        matte.fillStyle=fade;
        matte.fillRect(-3,-3,6,6);
        matte.restore();
        foreground.filter="none";
        foreground.globalCompositeOperation="destination-in";
        foreground.drawImage(mask,0,0);
        foreground.globalCompositeOperation="source-over";
        context.drawImage(sharp,0,0);
      }
    } else {
      context.save();
      if (look) context.filter = combinedPreviewFilter();
      drawFrame(context);
      context.restore();
    }
    if (watermark) drawWatermark(context,canvas);
    return {canvas,orientation:geometry.orientation};
  }

  async function thumbnailFromCanvas(source,orientation) {
    const thumb=document.createElement("canvas");
    const landscape=orientation==="landscape";
    thumb.width=landscape?116:80;
    thumb.height=landscape?78:106;
    const context=thumb.getContext("2d");
    if (!context) return null;
    context.drawImage(source,0,0,thumb.width,thumb.height);
    const url=thumb.toDataURL("image/jpeg",.68);
    return url.startsWith("data:image/jpeg;base64,")?{url,orientation}:null;
  }

  function animateFilmAdvance(existing) {
    const vertical=isFilmVertical();
    const manual=camera.session?.classList.contains("is-manual-landscape");
    // CSS rotates the entire camera in manual landscape; avoid screen-space
    // translation animations that could move film frames sideways.
    if (manual) return;
    requestAnimationFrame(()=>{
      existing.forEach(({node,left,top})=>{
        if (!node.isConnected || typeof node.animate!=="function") return;
        const rect=node.getBoundingClientRect();
        const delta=vertical ? top-rect.top : left-rect.left;
        if (Math.abs(delta)<1) return;
        const axis=vertical?"Y":"X";
        node.animate(
          [{transform:"translate"+axis+"("+delta+"px)"},{transform:"translate"+axis+"(0)"}],
          {duration:300,easing:"cubic-bezier(.16,1,.3,1)"}
        );
      });
    });
  }

  function trimFilmFrames() {
    if (!camera.filmTrack || !camera.filmEmpty) return;
    const vertical=isFilmVertical();
    const frames=[...camera.filmTrack.querySelectorAll(".camera-film-frame")];
    let total=(vertical ? camera.filmEmpty.offsetHeight : camera.filmEmpty.offsetWidth)||34;
    const gap=4;
    const available=(vertical ? camera.filmTrack.clientHeight : camera.filmTrack.clientWidth)||180;
    const keep=[];
    for (let i=frames.length-1;i>=0;i-=1) {
      const size=(vertical ? frames[i].offsetHeight : frames[i].offsetWidth)||34;
      if (total+gap+size>available) break;
      keep.unshift(frames[i]);
      total+=gap+size;
    }
    frames.forEach(frame=>{
      if (!keep.includes(frame)) {
        const record=camera.frames.find(item=>item.node===frame);
        if (record?.url) URL.revokeObjectURL(record.url);
        camera.frames=camera.frames.filter(item=>item.node!==frame);
        frame.remove();
      }
    });
  }

  function addFilmFrame(thumbnail,number,sequence=camera.captureSequence,{restoring=false}={}) {
    if (!camera.filmTrack || !camera.filmEmpty || !thumbnail?.url) return;
    const existing=[...camera.filmTrack.querySelectorAll(".camera-film-frame")].map(node=>{
      const rect=node.getBoundingClientRect();
      return {node,left:rect.left,top:rect.top};
    });
    const frame=document.createElement("div");
    frame.className="camera-film-frame "+thumbnail.orientation;
    frame.setAttribute("role","img");
    const image=document.createElement("i");
    image.className="camera-film-image";
    image.style.backgroundImage='url("'+thumbnail.url+'")';
    frame.appendChild(image);
    const count=document.createElement("span");
    count.textContent=String(number).padStart(2,"0");
    frame.appendChild(count);
    camera.filmTrack.insertBefore(frame,camera.filmEmpty);
    camera.frames.push({
      url:thumbnail.url,node:frame,orientation:thumbnail.orientation,
      localSequence:sequence
    });
    if(restoring)return;
    paintFilmFrame(camera.filmRecords.find(record=>record.sequence===sequence)||{sequence,state:"pending",progress:0,number});
    animateFilmAdvance(existing);
    frame.classList.add("is-new");
    frame.addEventListener("animationend",()=>frame.classList.remove("is-new"),{once:true});
    requestAnimationFrame(trimFilmFrames);
    camera.filmEmpty.classList.remove("pulse");
    void camera.filmEmpty.offsetWidth;
    camera.filmEmpty.classList.add("pulse");
  }

  async function animateCaptureToFilm(thumbnail,number) {
    if (!thumbnail?.url || !camera.flight || !camera.filmEmpty || !camera.preview) {
      addFilmFrame(thumbnail,number);
      return;
    }
    const source=camera.preview.getBoundingClientRect();
    const target=camera.filmEmpty.getBoundingClientRect();
    const landscape=thumbnail.orientation==="landscape";
    const startW=Math.min(landscape?175:135,source.width*.34);
    const startH=landscape?startW*.67:startW*1.32;
    const startX=source.left+source.width/2-startW/2;
    const startY=source.top+source.height/2-startH/2;
    camera.flight.style.backgroundImage='url("'+thumbnail.url+'")';
    camera.flight.hidden=false;
    if (typeof camera.flight.animate==="function") {
      const animation=camera.flight.animate([
        {left:startX+"px",top:startY+"px",width:startW+"px",height:startH+"px",opacity:1,transform:"rotate(-2deg) scale(1)"},
        {left:target.left+"px",top:target.top+"px",width:target.width+"px",height:target.height+"px",opacity:.9,transform:"rotate(1deg) scale(.96)"}
      ],{duration:540,easing:"cubic-bezier(.18,.82,.22,1)",fill:"forwards"});
      try { await animation.finished; } catch {}
      animation.cancel();
    }
    camera.flight.hidden=true;
    camera.flight.style.backgroundImage="";
    addFilmFrame(thumbnail,number);
  }

  async function capturePhoto() {
    const video=camera.video;
    if (camera.capturing || !camera.stream || !video.videoWidth || !video.videoHeight) return;
    if (cameraRemaining()<=0) {
      camera.message.textContent="You have no photos left.";
      camera.take.disabled=true;
      return;
    }
    camera.capturing=true;
    camera.take.disabled=true;
    if (camera.timer>0) {
      const done=await runCaptureTimer();
      if (!done) { camera.capturing=false;camera.take.disabled=cameraRemaining()<=0;return; }
    }
    flashCamera();
    navigator.vibrate?.(18);
    try {
      const raw=renderCaptureCanvas(video,{look:false,watermark:false});
      const final=renderCaptureCanvas(video,{look:true,watermark:true});
      if (!raw.canvas || !final.canvas) throw new Error("Canvas unavailable");
      const rawBlob=await new Promise(resolve=>raw.canvas.toBlob(resolve,"image/jpeg",.94));
      const photo=await new Promise(resolve=>final.canvas.toBlob(resolve,"image/jpeg",.93));
      if (!photo || !rawBlob) throw new Error("Photo capture failed");
      const thumbnail=await thumbnailFromCanvas(final.canvas,final.orientation);
      camera.localTaken+=1;
      camera.captureSequence+=1;
      const number=camera.photosUsed+camera.localTaken;
      updateCameraQuota();
      if(thumbnail?.url){
        camera.filmRecords.push({sequence:camera.captureSequence,number,url:thumbnail.url,orientation:thumbnail.orientation,state:"pending",progress:0});
        persistFilmPreviews();
        // Put the thumbnail straight on the film strip. Do not wait for a
        // flying animation or network transfer before releasing the shutter.
        addFilmFrame(thumbnail,number);
      }
      camera.message.textContent=camera.session?.dataset.liveUploads==="true"
        ? "Saving photo… Keep this page open."
        : "Photo taken. Waiting to save…";
      document.dispatchEvent(new CustomEvent("wedding:photo-captured",{
        detail:{
          blob:photo,
          rawBlob,
          filter:camera.filter,
          quality:"high",
          facingMode:camera.facingMode,
          orientation:final.orientation,
          watermarked:true,
          localSequence:camera.captureSequence,
          filmScope:camera.filmScope,
        }
      }));
    } catch(error) {
      camera.message.textContent="That photo couldn't be captured. Please try again.";
      console.error("Wedding camera capture failed:",error);
    } finally {
      camera.capturing=false;
      camera.take.disabled=cameraRemaining()<=0;
      const note=document.getElementById("camera-invitation-return-status");
      if(note&&note.textContent.includes("captured and saved"))note.textContent="";
    }
  }

  document.addEventListener("wedding:invitation-return-request",event=>{
    if(!camera.capturing)return;
    event.preventDefault();
    const note=document.getElementById("camera-invitation-return-status");
    if(note)note.textContent="Please wait until the photo is captured and saved.";
  });
  camera.start?.addEventListener("click",()=>startCamera());
  camera.take?.addEventListener("click",capturePhoto);
  camera.flip?.addEventListener("click",switchCamera);
  camera.aspectButtons.forEach(button =>
    button.addEventListener("click",()=>selectCameraAspect(button.dataset.cameraAspect)));
  camera.temperature?.addEventListener("input",event=>setCameraTemperature(event.target.value));
  camera.focusDistance?.addEventListener("input",event=>setManualFocus(event.target.value));
  camera.focusAuto?.addEventListener("click",resetAutoFocus);
  camera.beauty?.addEventListener("input",event=>setPortraitEffect("beauty",event.target.value));
  camera.aperture?.addEventListener("input",event=>setPortraitEffect("aperture",event.target.value));
  camera.torch?.addEventListener("click",toggleTorch);
  camera.timerButton?.addEventListener("click",cycleTimer);
  camera.railToggle?.addEventListener("click",()=>setRail(!camera.railOpen));
  document.addEventListener("pointerdown",dismissCameraPanelsOnOutsidePointer);
  document.addEventListener("keydown",event=>{
    if (event.key === "Escape" && (camera.railOpen || !camera.effectsPanel?.hidden)) {
      setRail(false);
      camera.railToggle?.focus();
    }
  });
  camera.effectsToggle?.addEventListener("click",()=>{
    const open=camera.effectsToggle.getAttribute("aria-expanded")==="true";
    if (open) closeCameraSheet(); else openCameraSheet();
  });
  document.querySelectorAll("[data-close-camera-sheet]").forEach(button =>
    button.addEventListener("click",closeCameraSheet)
  );

  setupCameraGestures();
  renderEffectCatalog();
  updateCameraOrientation();
  let resizeFrame=0;
  const onCameraViewportChange=()=>{
    updateCameraOrientation();
    if (!resizeFrame && camera.stream) resizeFrame=requestAnimationFrame(()=>{
      resizeFrame=0;
      updateCameraFrameGuide();
    });
  };
  window.addEventListener("resize",onCameraViewportChange,{passive:true});
  window.visualViewport?.addEventListener("resize",onCameraViewportChange,{passive:true});

  window.addEventListener("pagehide", stopStream);
  document.addEventListener("wedding:camera-mode", event => {
    if (!event.detail?.active) {
      resetCamera();
      document.body.classList.remove("camera-landscape");
      return;
    }
    configureCameraSession(event.detail);
    updateCameraOrientation();
  });
  function currentFilmRecord(data) {
    if(!camera.session || camera.session.hidden || data.filmScope!==camera.filmScope)return null;
    return camera.filmRecords.find(record=>record.sequence===data.localSequence)||null;
  }
  document.addEventListener("wedding:photo-progress",event=>{
    const data=event.detail||{},record=currentFilmRecord(data);
    if(!record || record.state!=="pending")return;
    record.progress=Math.max(record.progress,Number(data.progress)||0);
    paintFilmFrame(record);
    persistFilmPreviews();
  });
  document.addEventListener("wedding:photo-uploaded",event=>{
    const data=event.detail||{};
    if(!camera.session || camera.session.hidden || data.filmScope!==camera.filmScope)return;
    const record=currentFilmRecord(data);
    if(record && record.state!=="pending")return;
    const updated=Number(data.photosUsed);
    if(Number.isFinite(updated))camera.photosUsed=Math.max(camera.photosUsed,updated);
    camera.localTaken=Math.max(0,camera.localTaken-1);
    if(record){
      record.state="saved";record.progress=100;record.number=Number(data.frameNumber)||record.number;
      paintFilmFrame(record);persistFilmPreviews();
    }
    updateCameraQuota();
    if(camera.message)camera.message.textContent="Photo saved · "+cameraRemaining()+" photos left";
  });
  document.addEventListener("wedding:photo-upload-failed",event=>{
    const data=event.detail||{};
    if(!camera.session || camera.session.hidden || data.filmScope!==camera.filmScope)return;
    const record=currentFilmRecord(data);
    if(record && record.state!=="pending")return;
    camera.localTaken=Math.max(0,camera.localTaken-1);
    if(record){
      record.state="failed";record.progress=0;paintFilmFrame(record);persistFilmPreviews();
    }
    updateCameraQuota();
    if(camera.message)camera.message.textContent=event.detail?.message || "Upload failed — photo not confirmed. Try again.";
  });
  document.addEventListener("wedding:photo-synced",event=>{
    if (!camera.session || camera.session.hidden) return;
    const used=Number(event.detail?.photosUsed);
    if (Number.isFinite(used) && used>camera.photosUsed) {
      const previous=camera.photosUsed;
      camera.photosUsed=used;
      // Only lightweight sealed frames are mirrored from other phones.
      // Full guest images are never downloaded into the camera UI.
      if (camera.stream) {
        for (let number=Math.max(previous+1,used-5);number<=used;number+=1)
          addHistoryFrame(number);
        requestAnimationFrame(trimFilmFrames);
      }
    }
    updateCameraQuota();
  });

export {resetCamera};
