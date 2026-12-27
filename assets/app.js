(() => {
  "use strict";

  const BUILD = "20261225-visual1";
  const assetBase = new URL("./assets/", location.href);
  const loaderEl = document.getElementById("global-loader");
  const loaderTitle = document.getElementById("global-loader-title");
  const loaderDetail = document.getElementById("global-loader-detail");
  const loaderTasks = new Map();
  let loaderSequence = 0;

  function renderLoader() {
    if (!loaderEl) return;
    const tasks = [...loaderTasks.values()].filter(task => task.visible);
    if (!tasks.length) {
      loaderEl.hidden = true;
      document.body.classList.remove("global-loading-blocking");
      return;
    }
    const blockingTasks=tasks.filter(task=>task.blocking);
    const latest = blockingTasks.at(-1) || tasks.at(-1);
    loaderEl.hidden = false;
    if (loaderTitle) loaderTitle.textContent = latest.title || "Working on it…";
    if (loaderDetail) loaderDetail.textContent = latest.detail || "Just a moment.";
    document.body.classList.toggle(
      "global-loading-blocking",
      tasks.some(task => task.blocking)
    );
  }

  const WeddingUI = {
    begin(title, detail = "", options = {}) {
      const token = ++loaderSequence;
      const task = {
        title, detail,
        blocking: options.blocking === true,
        visible: false,
        timer: null,
      };
      loaderTasks.set(token, task);
      const delay = Number.isFinite(options.delay) ? options.delay : 300;
      task.timer = setTimeout(() => {
        if (!loaderTasks.has(token)) return;
        task.visible = true;
        renderLoader();
      }, Math.max(0, delay));
      return token;
    },
    update(token, title, detail = "") {
      const task = loaderTasks.get(token);
      if (!task) return;
      if (title) task.title = title;
      if (detail !== undefined) task.detail = detail;
      renderLoader();
    },
    end(token) {
      const task = loaderTasks.get(token);
      if (!task) return;
      clearTimeout(task.timer);
      loaderTasks.delete(token);
      renderLoader();
    },
    async run(work, title, detail = "", options = {}) {
      const token = this.begin(title, detail, options);
      try {
        return await (typeof work === "function" ? work() : work);
      } finally {
        this.end(token);
      }
    },
  };
  window.WeddingUI = WeddingUI;

  const featureModules = new Map();
  let cameraControls=null;
  let cameraControlsPromise=null;
  function ensureCameraControls(){
    if(!cameraControlsPromise){
      cameraControlsPromise=import(featureUrl("camera-controls.js"))
        .then(module=>{cameraControls=module;return module;})
        .catch(error=>{cameraControlsPromise=null;throw error;});
    }
    return cameraControlsPromise;
  }
  function featureUrl(file) {
    return new URL(file + "?v=" + (file==="camera-controls.js"?"20261227-return1":file==="planner.js"?"20261227-booklet1":file==="guest-camera.js"?"20261227-return1":file==="wedding-media.js"?"20261227-media1":BUILD), assetBase).href;
  }
  async function ensureViewModule(view) {
    const files = {
      planner: "planner.js",
      camera: "guest-camera.js",
      system: "firebase-init.js",
    };
    const file = files[view];
    if (!file) return;
    if (!featureModules.has(view)) {
      const copy = {
        planner: ["Opening Wedding Studio…", "Loading secure organizer tools."],
        camera: ["Preparing Wedding Camera…", "Loading invitation access and camera tools."],
        system: ["Checking project services…", "Loading Firebase configuration status."],
      }[view];
      const token = WeddingUI.begin(copy[0], copy[1], {
        blocking: false,
        delay: 300,
      });
      const promise = (async()=>{
        if(view==="camera")await ensureCameraControls();
        return import(featureUrl(file));
      })()
        .catch(error => {
          featureModules.delete(view);
          throw error;
        })
        .finally(() => WeddingUI.end(token));
      featureModules.set(view, promise);
    }
    return featureModules.get(view);
  }

  const views = new Set(["home", "planner", "camera", "system"]);
  const navButtons = [...document.querySelectorAll("[data-view]")];
  const viewElements = [...document.querySelectorAll(".view")];
  const motionOK = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const finePointer = window.matchMedia("(pointer: fine)").matches;
  // Prefer a low-cost rendering path on mobile even when the user has not
  // enabled the system's reduced-motion accessibility setting.
  const mobilePerformance = window.matchMedia("(pointer: coarse)").matches ||
    window.matchMedia("(max-width: 820px)").matches;
  const viewTransitionsOK = motionOK && finePointer && !mobilePerformance;
  let activeView = null;

  document.documentElement.classList.add("motion-ready");

  const revealObserver = motionOK && !mobilePerformance && "IntersectionObserver" in window
    ? new IntersectionObserver(entries => {
        entries.forEach(entry => {
          if (!entry.isIntersecting) return;
          entry.target.classList.add("is-revealed");
          revealObserver.unobserve(entry.target);
        });
      }, { threshold: 0.12, rootMargin: "0px 0px -6% 0px" })
    : null;

  function registerReveals(scope = document) {
    const selectors = [
      ".section-heading", ".hero-copy > *", ".facts .fact", ".intro-strip > *",
      ".invitation-access", ".guest-rsvp-card", ".camera-shell", ".capsule-info > *",
      ".system-node", ".system-details > div", ".project-state", ".planner-access-gate"
    ];
    const nodes = [...scope.querySelectorAll(selectors.join(","))];
    nodes.forEach((node, index) => {
      if (node.dataset.revealReady) return;
      node.dataset.revealReady = "1";
      node.classList.add("reveal");
      node.style.setProperty("--reveal-delay", Math.min(index % 7, 6) * 55 + "ms");
      if (revealObserver) revealObserver.observe(node);
      else node.classList.add("is-revealed");
    });
  }

  function createAmbience() {
    const ambient = document.createElement("div");
    ambient.className = "ambient-layer";
    ambient.setAttribute("aria-hidden", "true");

    let glow = null;
    if (finePointer) {
      glow = document.createElement("i");
      glow.className = "pointer-glow";
      ambient.appendChild(glow);
    }

    const progress = document.createElement("i");
    progress.className = "experience-progress";
    document.body.appendChild(progress);
    let progressFrame = 0;
    const updateProgress = () => {
      if (document.hidden || document.body.dataset.activeView !== "home" || progressFrame) return;
      progressFrame = requestAnimationFrame(() => {
        progressFrame = 0;
        const max = Math.max(1, document.documentElement.scrollHeight - innerHeight);
        progress.style.setProperty("--scroll", Math.min(1, Math.max(0, scrollY / max)));
      });
    };
    updateProgress();
    addEventListener("scroll", updateProgress, { passive: true });

    const mobileAmbient =
      window.matchMedia("(pointer: coarse)").matches ||
      window.matchMedia("(max-width: 820px)").matches;

    if (motionOK) {
      // The mobile scene needs fewer layers to retain the same visual motif.
      const petalCount = mobileAmbient ? 4 : 24;
      const heartCount = mobileAmbient ? 1 : 9;

      for (let i = 0; i < petalCount; i++) {
        const petal = document.createElement("span");
        petal.className = "ambient-petal";
        petal.style.setProperty("--x", (2 + Math.random() * 96).toFixed(1) + "%");
        petal.style.setProperty("--delay", (-Math.random() * 22).toFixed(2) + "s");
        petal.style.setProperty("--duration", (15 + Math.random() * 17).toFixed(2) + "s");
        petal.style.setProperty("--drift", ((Math.random() - .5) * 180).toFixed(0) + "px");
        petal.style.setProperty("--scale", (.35 + Math.random() * .85).toFixed(2));
        petal.style.setProperty("--blur", (Math.random() * 1.4).toFixed(1) + "px");
        ambient.appendChild(petal);
      }

      for (let i = 0; i < heartCount; i++) {
        const heart = document.createElement("span");
        heart.className = "ambient-heart";
        heart.textContent = "♥";
        heart.style.setProperty("--hx", (4 + Math.random() * 92).toFixed(1) + "%");
        heart.style.setProperty("--hy", (7 + Math.random() * 82).toFixed(1) + "%");
        heart.style.setProperty("--hsize", (mobileAmbient ? 28 + Math.random() * 46 : 28 + Math.random() * 88).toFixed(0) + "px");
        heart.style.setProperty("--hblur", (5 + Math.random() * 9).toFixed(0) + "px");
        heart.style.setProperty("--hopacity", (.025 + Math.random() * .05).toFixed(3));
        heart.style.setProperty("--hdelay", (-Math.random() * 14).toFixed(2) + "s");
        ambient.appendChild(heart);
      }
    }
    document.body.appendChild(ambient);

    if (finePointer && glow) {
      let pointerFrame = 0;
      let px = -1000, py = -1000;
      window.addEventListener("pointermove", event => {
        px = event.clientX; py = event.clientY;
        if (pointerFrame) return;
        pointerFrame = requestAnimationFrame(() => {
          pointerFrame = 0;
          glow.style.setProperty("--gx", px + "px");
          glow.style.setProperty("--gy", py + "px");
        });
      }, { passive: true });
    }
  }

  function setupHomeMusic() {
    const button = document.getElementById("home-music-toggle");
    const player = document.getElementById("home-music-player");
    if (!button || !player) return;

    const closePlayer = () => {
      player.replaceChildren();
      player.hidden = true;
      button.setAttribute("aria-expanded", "false");
      button.classList.remove("is-playing");
      const label = button.querySelector(".music-orb-label");
      if (label) label.textContent = "Play our song";
    };

    const openPlayer = () => {
      const iframe = document.createElement("iframe");
      iframe.title = "I Like You So Much, You'll Know It — Ysabelle Cuevas (official)";
      iframe.src = "https://www.youtube-nocookie.com/embed/oVyDjvq0SHY?autoplay=1&rel=0&modestbranding=1&playsinline=1";
      iframe.width = "100%";
      iframe.height = "315";
      iframe.loading = "lazy";
      iframe.setAttribute("frameborder", "0");
      iframe.setAttribute("allow", "autoplay; encrypted-media; fullscreen; picture-in-picture");
      iframe.setAttribute("allowfullscreen", "");
      player.replaceChildren(iframe);
      player.hidden = false;
      button.setAttribute("aria-expanded", "true");
      button.classList.add("is-playing");
      const label = button.querySelector(".music-orb-label");
      if (label) label.textContent = "Hide player";
      player.scrollIntoView({ behavior: motionOK ? "smooth" : "auto", block: "nearest" });
    };

    button.addEventListener("click", () => {
      if (button.getAttribute("aria-expanded") === "true") closePlayer();
      else openPlayer();
    });

    return closePlayer;
  }

  function setupDeviceTilt() {
    const button = document.getElementById("motion-toggle");
    const supported = motionOK && window.isSecureContext &&
      typeof window.DeviceOrientationEvent !== "undefined";
    const mobileLike = window.matchMedia("(pointer: coarse)").matches ||
      navigator.maxTouchPoints > 0;

    if (!button || !supported || !mobileLike) return;

    button.hidden = false;
    button.classList.add("is-supported");

    let baseBeta = null;
    let baseGamma = null;
    let smoothX = 0;
    let smoothY = 0;
    let frame = 0;
    let enabled = false;
    let lastBurst = 0;
    let lastTiltPaint=0;

    const clamp = (n, min, max) => Math.min(max, Math.max(min, n));

    function resetBaseline() {
      baseBeta = null;
      baseGamma = null;
      smoothX = 0;
      smoothY = 0;
    }

    function burst(direction) {
      const now = performance.now();
      if (now - lastBurst < 1800 || document.body.dataset.activeView !== "home") return;
      lastBurst = now;

      const layer = document.querySelector(".ambient-layer");
      if (!layer) return;

      for (let i = 0; i < 6; i++) {
        const spark = document.createElement("span");
        spark.className = "tilt-spark";
        spark.textContent = i % 3 === 0 ? "✦" : "♥";
        spark.style.setProperty("--spark-side", direction > 0 ? "88%" : "12%");
        spark.style.setProperty("--spark-y", (30 + Math.random() * 45).toFixed(0) + "%");
        spark.style.setProperty("--spark-x", ((Math.random() - .5) * 90).toFixed(0) + "px");
        spark.style.setProperty("--spark-rise", (-55 - Math.random() * 110).toFixed(0) + "px");
        spark.style.setProperty("--spark-delay", (Math.random() * .18).toFixed(2) + "s");
        layer.appendChild(spark);
        spark.addEventListener("animationend", () => spark.remove(), { once: true });
      }
    }

    function paintTilt(x, y) {
      const root = document.documentElement;
      root.style.setProperty("--device-x", x.toFixed(3));
      root.style.setProperty("--device-y", y.toFixed(3));
      root.style.setProperty("--phone-photo-transform",
        "translate3d(" + (x*24).toFixed(1) + "px," + (y*17).toFixed(1) + "px,36px) " +
        "rotate(" + (-11+x*3).toFixed(2) + "deg) rotateX(" + (y*-4).toFixed(2) +
        "deg) rotateY(" + (x*5).toFixed(2) + "deg)");
      root.style.setProperty("--phone-seal-transform",
        "translate3d(" + (x*-19).toFixed(1) + "px," + (y*-13).toFixed(1) + "px,46px) " +
        "rotate(" + (12-x*4).toFixed(2) + "deg)");
      root.style.setProperty("--phone-flower-one-transform",
        "translate3d(" + (x*-13).toFixed(1) + "px," + (y*-10).toFixed(1) + "px,18px) rotate(20deg)");
      root.style.setProperty("--phone-flower-two-transform",
        "translate3d(" + (x*15).toFixed(1) + "px," + (y*10).toFixed(1) + "px,18px) rotate(-25deg)");
      root.style.setProperty("--phone-script-transform",
        "translate3d(" + (x*11).toFixed(1) + "px," + (y*8).toFixed(1) + "px,22px) rotate(-10deg)");
      root.style.setProperty("--phone-light-transform",
        "translate3d(" + (x*18).toFixed(1) + "px," + (y*14).toFixed(1) + "px,0)");
      root.style.setProperty("--phone-heart-translate",
        (x*-24).toFixed(1) + "px " + (y*-18).toFixed(1) + "px");
      root.style.setProperty("--phone-petal-margin", (x*13).toFixed(1) + "px");
      root.style.setProperty("--phone-music-transform",
        "perspective(900px) rotateY(" + (x*1.8).toFixed(2) + "deg) rotateX(" +
        (y*-1.3).toFixed(2) + "deg)");

      document.body.classList.toggle("phone-tilting", Math.abs(x) + Math.abs(y) > .12);
      if (Math.abs(x) > .76) burst(x);
    }

    function onOrientation(event) {
      if (!enabled || document.hidden || document.body.dataset.activeView !== "home") return;
      const now=performance.now();
      if (now-lastTiltPaint<55) return;
      lastTiltPaint=now;
      if (typeof event.beta !== "number" || typeof event.gamma !== "number") return;

      if (baseBeta === null || baseGamma === null) {
        baseBeta = event.beta;
        baseGamma = event.gamma;
        return;
      }

      const angle = Number(screen.orientation?.angle || window.orientation || 0);
      let rawX;
      let rawY;

      if (Math.abs(angle) === 90 || Math.abs(angle) === 270) {
        const direction = angle === 90 || angle === -270 ? 1 : -1;
        rawX = direction * (event.beta - baseBeta) / 26;
        rawY = -direction * (event.gamma - baseGamma) / 23;
      } else {
        rawX = (event.gamma - baseGamma) / 23;
        rawY = (event.beta - baseBeta) / 28;
      }

      const targetX = clamp(rawX, -1, 1);
      const targetY = clamp(rawY, -1, 1);
      smoothX += (targetX - smoothX) * .16;
      smoothY += (targetY - smoothY) * .16;

      if (!frame) {
        frame = requestAnimationFrame(() => {
          frame = 0;
          paintTilt(smoothX, smoothY);
        });
      }
    }

    async function enableTilt() {
      button.disabled = true;
      const label = button.querySelector("strong");
      const sub = button.querySelector("small");
      if (label) label.textContent = "Requesting motion…";

      try {
        if (typeof DeviceOrientationEvent.requestPermission === "function") {
          const permission = await DeviceOrientationEvent.requestPermission();
          if (permission !== "granted") throw new Error("Motion permission was not granted.");
        }

        enabled = true;
        resetBaseline();
        window.addEventListener("deviceorientation", onOrientation, { passive: true });
        window.addEventListener("orientationchange", resetBaseline, { passive: true });
        button.setAttribute("aria-pressed", "true");
        button.classList.add("is-on");
        if (label) label.textContent = "Tilt magic is on";
        if (sub) sub.textContent = "Gently move your phone";
      } catch (error) {
        enabled = false;
        button.setAttribute("aria-pressed", "false");
        if (label) label.textContent = "Enable tilt magic";
        if (sub) sub.textContent = "Motion access was not enabled";
        console.info("Device orientation unavailable:", error);
      } finally {
        button.disabled = false;
      }
    }

    button.addEventListener("click", () => {
      if (!enabled) {
        enableTilt();
        return;
      }
      enabled = false;
      window.removeEventListener("deviceorientation", onOrientation);
      resetBaseline();
      paintTilt(0, 0);
      button.setAttribute("aria-pressed", "false");
      button.classList.remove("is-on");
      const label = button.querySelector("strong");
      const sub = button.querySelector("small");
      if (label) label.textContent = "Enable tilt magic";
      if (sub) sub.textContent = "Move your phone to animate the page";
    });

    document.addEventListener("visibilitychange", () => {
      if (document.hidden && enabled) paintTilt(0, 0);
    });
  }

  function setupVenueJourney() {
    const section = document.getElementById("venue-journey");
    if (!section) return;

    const venueName = document.getElementById("venue-name");
    const address = document.getElementById("venue-address");
    const note = document.getElementById("venue-note");
    const mapTitle = document.getElementById("venue-map-title");
    const mapFrame = document.getElementById("venue-map-frame");
    const form = document.getElementById("venue-route-form");
    const originInput = document.getElementById("venue-origin");
    const useLocation = document.getElementById("venue-use-location");
    const openMaps = document.getElementById("venue-open-maps");
    const status = document.getElementById("venue-route-status");
    const modeWrap = document.getElementById("venue-travel-modes");

    let travelMode = "driving";
    let geoOrigin = "";
    let destination = "";
    let routePreviewed = false;

    function modeFlag(mode) {
      return mode === "walking" ? "w" : mode === "transit" ? "r" : "d";
    }
    function currentOrigin() {
      return geoOrigin || originInput?.value.trim() || "";
    }
    function mapsDirectionsUrl(origin = currentOrigin()) {
      const params = new URLSearchParams({api:"1",destination,travelmode:travelMode});
      if (origin) params.set("origin", origin);
      return "https://www.google.com/maps/dir/?" + params.toString();
    }
    function destinationEmbed() {
      return "https://www.google.com/maps?q=" + encodeURIComponent(destination) + "&output=embed";
    }
    function routeEmbed(origin) {
      return "https://www.google.com/maps?output=embed&saddr=" +
        encodeURIComponent(origin) + "&daddr=" + encodeURIComponent(destination) +
        "&dirflg=" + modeFlag(travelMode);
    }
    function updateMapsLink() {
      if (!openMaps || !destination) return;
      openMaps.href = mapsDirectionsUrl();
    }
    function applyVenue(detail = {}) {
      const name=String(detail.venueName||"").trim();
      const city=String(detail.city||"").trim();
      destination=[name,city].filter(Boolean).join(", ");
      section.hidden=!destination;
      if (!destination) {
        if(mapFrame)mapFrame.removeAttribute("src");
        return;
      }
      if(venueName)venueName.textContent=name || "Wedding venue";
      if(address)address.textContent=city || "Location to be confirmed";
      if(note)note.textContent="Please check your invitation for arrival details.";
      if(mapTitle)mapTitle.textContent=name || city || "Wedding venue";
      // Do not start a third-party map while a guest is on another route.
      // The iframe already uses native lazy loading once the home route opens.
      if(mapFrame&&document.body.dataset.activeView==="home")mapFrame.src=destinationEmbed();
      else if(mapFrame)mapFrame.removeAttribute("src");
      routePreviewed=false;
      updateMapsLink();
      if(status)status.textContent="Enter your starting point to preview directions.";
    }

    document.addEventListener("wedding:public-details",event=>applyVenue(event.detail||{}));
    document.addEventListener("wedding:view-change",event=>{
      if(event.detail?.view==="home"&&destination&&mapFrame&&!mapFrame.hasAttribute("src")){
        mapFrame.src=destinationEmbed();
      }
    });

    originInput?.addEventListener("input",()=>{
      geoOrigin="";
      routePreviewed=false;
      updateMapsLink();
      if(status)status.textContent="Ready to preview your route.";
    });

    modeWrap?.querySelectorAll("[data-travel-mode]").forEach(button=>{
      button.addEventListener("click",()=>{
        travelMode=button.dataset.travelMode||"driving";
        modeWrap.querySelectorAll("[data-travel-mode]").forEach(node=>
          node.classList.toggle("active",node===button)
        );
        updateMapsLink();
        const origin=currentOrigin();
        if(routePreviewed && origin && mapFrame && destination){
          mapFrame.src=routeEmbed(origin);
          if(status)status.textContent="Updated "+travelMode+" route preview.";
        }
      });
    });

    form?.addEventListener("submit",event=>{
      event.preventDefault();
      if(!destination){
        if(status)status.textContent="Wedding venue details are not available yet.";
        return;
      }
      const origin=currentOrigin();
      if(!origin){
        if(status)status.textContent="Enter where you're coming from first.";
        originInput?.focus();
        return;
      }
      routePreviewed=true;
      const token=WeddingUI.begin("Building your route…","Loading the map preview.",{blocking:false,delay:180});
      if(mapFrame){
        const done=()=>WeddingUI.end(token);
        mapFrame.addEventListener("load",done,{once:true});
        setTimeout(done,7000);
        mapFrame.src=routeEmbed(origin);
      }else WeddingUI.end(token);
      updateMapsLink();
      if(status)status.textContent="Showing a "+travelMode+" route preview. Open Maps for live navigation.";
      mapFrame?.scrollIntoView({behavior:motionOK?"smooth":"auto",block:"nearest"});
    });

    useLocation?.addEventListener("click",()=>{
      if(!navigator.geolocation){
        if(status)status.textContent="Location access isn't available. Type your starting point instead.";
        return;
      }
      if(!destination){
        if(status)status.textContent="Wedding venue details are not available yet.";
        return;
      }
      useLocation.disabled=true;
      if(status)status.textContent="Requesting your current location…";
      const token=WeddingUI.begin("Finding your location…","Your browser may ask for location permission.",{blocking:false,delay:180});
      navigator.geolocation.getCurrentPosition(position=>{
        geoOrigin=position.coords.latitude.toFixed(6)+","+position.coords.longitude.toFixed(6);
        if(originInput)originInput.value="Current location";
        routePreviewed=true;
        if(mapFrame)mapFrame.src=routeEmbed(geoOrigin);
        updateMapsLink();
        if(status)status.textContent="Current location added. Open Maps for live navigation.";
        useLocation.disabled=false;
        WeddingUI.end(token);
      },error=>{
        geoOrigin="";
        if(status)status.textContent=error.code===1
          ?"Location permission was not granted. Type your starting point instead."
          :"We couldn't get your location. Type your starting point instead.";
        useLocation.disabled=false;
        WeddingUI.end(token);
      },{enableHighAccuracy:false,timeout:9000,maximumAge:120000});
    });
  }

  function setupHeroParallax() {
    const art = document.querySelector(".hero-art");
    if (!art || !finePointer || !motionOK) return;
    art.addEventListener("pointermove", event => {
      const r = art.getBoundingClientRect();
      const x = (event.clientX - r.left) / r.width - .5;
      const y = (event.clientY - r.top) / r.height - .5;
      art.style.setProperty("--hero-x", x.toFixed(3));
      art.style.setProperty("--hero-y", y.toFixed(3));
    });
    art.addEventListener("pointerleave", () => {
      art.style.setProperty("--hero-x", "0");
      art.style.setProperty("--hero-y", "0");
    });
  }

  function setupTilt() {
    if (!finePointer || !motionOK) return;
    // Keep decorative movement on the public home page only. Studio forms
    // and camera controls must remain steady under the pointer.
    const selector = "#view-home .fact";
    document.querySelectorAll(selector).forEach(card => {
      if (card.dataset.tiltReady) return;
      card.dataset.tiltReady = "1";
      card.classList.add("tilt-card");
      card.addEventListener("pointermove", event => {
        const r = card.getBoundingClientRect();
        const dx = (event.clientX - r.left) / r.width - .5;
        const dy = (event.clientY - r.top) / r.height - .5;
        card.style.setProperty("--tilt-y", (dx * 4.5).toFixed(2) + "deg");
        card.style.setProperty("--tilt-x", (-dy * 4.5).toFixed(2) + "deg");
        card.style.setProperty("--shine-x", ((dx + .5) * 100).toFixed(0) + "%");
        card.style.setProperty("--shine-y", ((dy + .5) * 100).toFixed(0) + "%");
      });
      card.addEventListener("pointerleave", () => {
        card.style.setProperty("--tilt-x", "0deg");
        card.style.setProperty("--tilt-y", "0deg");
      });
    });
  }

  function setupMagneticButtons() {
    if (!finePointer || !motionOK) return;
    document.querySelectorAll("#view-home .button,#view-home .text-link").forEach(button => {
      if (button.dataset.magneticReady) return;
      button.dataset.magneticReady = "1";
      button.classList.add("magnetic");
      button.addEventListener("pointermove", event => {
        if (button.disabled) return;
        const r = button.getBoundingClientRect();
        const x = (event.clientX - (r.left + r.width / 2)) * .11;
        const y = (event.clientY - (r.top + r.height / 2)) * .16;
        button.style.setProperty("--mag-x", x.toFixed(1) + "px");
        button.style.setProperty("--mag-y", y.toFixed(1) + "px");
      });
      button.addEventListener("pointerleave", () => {
        button.style.setProperty("--mag-x", "0px");
        button.style.setProperty("--mag-y", "0px");
      });
    });
  }

  function setupRipples() {
    if(!motionOK)return;
    document.addEventListener("pointerdown", event => {
      if(document.body.dataset.activeView!=="home")return;
      const target = event.target.closest(".button,.planner-nav,.main-nav button,.invitation-row");
      if (!target || target.disabled) return;
      const r = target.getBoundingClientRect();
      const ripple = document.createElement("span");
      ripple.className = "tap-ripple";
      ripple.style.left = event.clientX - r.left + "px";
      ripple.style.top = event.clientY - r.top + "px";
      target.appendChild(ripple);
      ripple.addEventListener("animationend", () => ripple.remove(), { once: true });
      setTimeout(()=>ripple.remove(),800);
    });
  }

  function setupSealSurprise() {
    const seal = document.querySelector(".art-seal");
    if (!seal) return;
    seal.setAttribute("role", "button");
    seal.setAttribute("tabindex", "0");
    seal.setAttribute("aria-label", "Send a little love");
    const celebrate = () => {
      seal.classList.remove("seal-pop");
      void seal.offsetWidth;
      seal.classList.add("seal-pop");
      for (let i = 0; i < 9; i++) {
        const heart = document.createElement("span");
        heart.className = "floating-heart";
        heart.textContent = i % 3 === 0 ? "✦" : "♥";
        heart.style.setProperty("--hx", ((Math.random() - .5) * 160).toFixed(0) + "px");
        heart.style.setProperty("--hy", (-70 - Math.random() * 110).toFixed(0) + "px");
        heart.style.left = "50%";
        heart.style.top = "50%";
        seal.appendChild(heart);
        heart.addEventListener("animationend", () => heart.remove(), { once: true });
      }
    };
    seal.addEventListener("click", celebrate);
    seal.addEventListener("keydown", event => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        celebrate();
      }
    });
  }

  function setupHeaderScroll() {
    const header=document.querySelector(".site-header");
    const measure=()=>{
      if(!header)return;
      const height=Math.ceil(header.getBoundingClientRect().height);
      if(height>0)document.documentElement.style.setProperty("--site-nav-height",height+"px");
    };
    const apply=()=>document.body.classList.toggle("page-scrolled",window.scrollY>26);
    measure();apply();
    if(header&&"ResizeObserver" in window)new ResizeObserver(measure).observe(header);
    window.addEventListener("resize",measure,{passive:true});
    window.addEventListener("scroll",apply,{passive:true});
  }

  function refreshInteractions(scope = document) {
    registerReveals(scope);
    if(document.body.dataset.activeView==="home"){
      setupTilt();
      setupMagneticButtons();
    }
  }

  function updateOrganizerNavigation(){
    const item=document.querySelector('[data-view="planner"]');
    if(item)item.hidden=document.body.dataset.activeView!=="planner"&&document.body.dataset.organizerAuthorized!=="true";
    const system=document.querySelector('[data-view="system"]');if(system)system.hidden=true;
  }
  document.addEventListener("wedding:organizer-access",event=>{document.body.dataset.organizerAuthorized=String(event.detail?.authorized===true);updateOrganizerNavigation();});
  // Avoid the parser fetching images for hidden routes. Once activated,
  // native image loading and the public-media subscription work as before.
  function activateViewImages(section) {
    if(!section)return;
    for(const element of section.querySelectorAll("[data-view-srcset]")){
      if(!element.hasAttribute("srcset"))element.setAttribute("srcset",element.dataset.viewSrcset);
      element.removeAttribute("data-view-srcset");
    }
    for(const element of section.querySelectorAll("[data-view-src]")){
      if(!element.hasAttribute("src"))element.setAttribute("src",element.dataset.viewSrc);
      element.removeAttribute("data-view-src");
    }
  }
  function applyView(view) {
    document.body.dataset.activeView = view;
    if(view==="home")initializeHomeExperience();
    updateOrganizerNavigation();
    if (view !== "home" && typeof closeHomeMusic === "function") closeHomeMusic();
    if (view !== "camera") {
      document.dispatchEvent(new CustomEvent("wedding:camera-exit-request"));
    }

    viewElements.forEach(section => {
      const active = section.id === "view-" + view;
      section.hidden = !active;
      section.classList.toggle("is-active", active);
    });
    navButtons.forEach(button => {
      if (button.dataset.view === view) button.setAttribute("aria-current", "page");
      else button.removeAttribute("aria-current");
    });
    if (view !== "camera") cameraControls?.resetCamera();

    const title = view === "home" ? "Angela & Joseph" :
      view === "planner" ? "Planning Studio" :
      view === "camera" ? "Photo Time Capsule" : "Project Blueprint";
    document.title = title + " | Wedding";
    window.scrollTo({top:0,left:0,behavior:"instant"});

    const activeSection = document.getElementById("view-" + view);
    if (activeSection) {
      activateViewImages(activeSection);
      activeSection.querySelectorAll(".reveal").forEach(node => {
        if (!node.classList.contains("is-revealed") && revealObserver) revealObserver.observe(node);
      });
      requestAnimationFrame(() => refreshInteractions(activeSection));
    }
    document.dispatchEvent(new CustomEvent("wedding:view-change", { detail: { view } }));
  }

  async function switchView(next) {
    // Previously issued personalized links open the booklet. The explicit
    // camera destination is marked without putting a private code in a query.
    const invitationMatch=/^camera\/([A-HJ-NP-Z2-9]{8})$/i.exec(next);
    if(invitationMatch&&new URL(location.href).searchParams.get("camera")!=="1"){
      location.replace(new URL("./guest-details.html#"+invitationMatch[1].toUpperCase(),location.href).href);
      return;
    }
    if(invitationMatch)window.WeddingInvitationReturn?.candidate(invitationMatch[1].toUpperCase());
    const requested = next.startsWith("camera/") ? "camera" : next;
    const view = views.has(requested) ? requested : "home";

    if (activeView !== null && view !== activeView && viewTransitionsOK && document.startViewTransition) {
      document.startViewTransition(() => applyView(view));
    } else {
      applyView(view);
    }
    activeView = view;
    if(view==="home"||view==="camera"){
      import(featureUrl("wedding-media.js")).then(m=>{
        if(activeView!==view)return;
        m.startMedia(view==="camera"?["invitationCover"]:m.HOME_SLOTS.filter(slot=>slot!=="invitationCover"));
      }).catch(error=>console.warn("Website visuals unavailable:",error));
    }

    try {
      await ensureViewModule(view);
    } catch (error) {
      console.error("Could not load " + view + " module", error);
      const fallback =
        view === "planner" ? document.getElementById("planner-access-message") :
        view === "camera" ? document.getElementById("invitation-status") :
        document.getElementById("firebase-status");
      if (fallback) fallback.textContent = "This section could not finish loading. Please refresh and try again.";
    }
  }

  function navigate(view) {
    if (!views.has(view)) view = "home";
    if (location.hash === "#" + view) switchView(view);
    else location.hash = "#" + view;
  }

  function openGuestDestination(view){
    if(view==="camera"&&window.WeddingInvitationReturn?.get()){
      window.WeddingInvitationReturn.open();
      return;
    }
    navigate(view);
  }
  document.querySelectorAll("[data-view]").forEach(button => {
    button.addEventListener("click", () => openGuestDestination(button.dataset.view));
  });
  document.querySelectorAll("[data-go]").forEach(button => {
    button.addEventListener("click", () => openGuestDestination(button.dataset.go));
  });
  document.querySelectorAll("[data-return-invitation]").forEach(button=>{
    button.addEventListener("click",()=>{
      if(window.WeddingInvitationReturn)window.WeddingInvitationReturn.open();
      else location.assign(new URL("./guest-details.html",location.href).href);
    });
  });

  window.addEventListener("hashchange", () => switchView(location.hash.slice(1)));
  document.addEventListener("visibilitychange",()=>{
    document.body.classList.toggle("page-in-background",document.hidden);
  });
  const plannerWorkspace = document.getElementById("planner-workspace");
  if (plannerWorkspace && "MutationObserver" in window) {
    let plannerRefreshQueued = false;
    new MutationObserver(() => {
      if (plannerRefreshQueued) return;
      plannerRefreshQueued = true;
      requestAnimationFrame(() => {
        plannerRefreshQueued = false;
        refreshInteractions(plannerWorkspace);
      });
    }).observe(plannerWorkspace, { childList: true });
  }

  // Decorative homepage work must not delay guests opening a private
  // invitation or organizers opening their workspace.
  let homeInitialized=false;
  let closeHomeMusic;
  function initializeHomeExperience(){
    if(homeInitialized)return;
    homeInitialized=true;
    createAmbience();
    closeHomeMusic=setupHomeMusic();
    setupHeroParallax();
    setupDeviceTilt();
    setupSealSurprise();
  }
  setupVenueJourney();
  setupHeaderScroll();
  setupRipples();
  refreshInteractions();

  // Real invitation verification and Drive uploads depend on deployed
  // protected Firebase Cloud Functions and owner-managed camera access.
  // Date, weekday, countdown and venue are read from the public-safe
  // Firebase projection, never from the private organizer document.
  import(featureUrl("public-wedding.js"))
    .then(module=>module.start())
    .catch(error=>console.warn("Public wedding details unavailable:",error));
  switchView(location.hash.slice(1));
})();