(() => {
  // Mobile navigation drawer
  const navToggle = document.getElementById("navToggle");
  const mobileNav = document.getElementById("mobileNav");
  if (navToggle && mobileNav) {
    navToggle.addEventListener("click", () => {
      const open = navToggle.getAttribute("aria-expanded") === "true";
      navToggle.setAttribute("aria-expanded", String(!open));
      mobileNav.hidden = open;
    });
    mobileNav.querySelectorAll("a").forEach((el) => {
      el.addEventListener("click", () => {
        navToggle.setAttribute("aria-expanded", "false");
        mobileNav.hidden = true;
      });
    });
  }

  // Interactive Darkroom Loupe + Live Looks + Tone Dials + SVG Histogram
  const slider = document.getElementById("compareSlider");
  const gradedImg = document.getElementById("loupeGraded");
  const divider = document.getElementById("loupeDivider");
  const lookBtns = document.querySelectorAll(".look-btn");
  const activeLookLabel = document.getElementById("activeLookLabel");
  const loupeRightTag = document.getElementById("loupeRightTag");
  const expDial = document.getElementById("expDial");
  const conDial = document.getElementById("conDial");
  const warmDial = document.getElementById("warmDial");
  const expVal = document.getElementById("expVal");
  const conVal = document.getElementById("conVal");
  const warmVal = document.getElementById("warmVal");
  const resetDials = document.getElementById("resetDials");
  const histR = document.getElementById("histPathR");
  const histG = document.getElementById("histPathG");
  const histB = document.getElementById("histPathB");

  const LOOKS = {
    editorial: { label: "EDITORIAL P3", sat: 1.06, con: 1.06, bri: 1.02, sep: 0.02, hue: 0, exp: 15, c: 12, w: 4 },
    tungsten:  { label: "WARM TUNGSTEN", sat: 1.12, con: 1.08, bri: 1.03, sep: 0.16, hue: -4, exp: 18, c: 16, w: 18 },
    silver:    { label: "SILVER B&W", sat: 0.0,  con: 1.24, bri: 1.04, sep: 0.04, hue: 0, exp: 10, c: 28, w: 0 },
    cinema:    { label: "CLEAN CINEMA", sat: 0.94, con: 1.12, bri: 1.0,  sep: 0.06, hue: 6, exp: 8,  c: 18, w: -6 },
  };

  let currentLook = "editorial";

  function syncCompare() {
    if (!slider || !gradedImg || !divider) return;
    const pct = Number(slider.value);
    gradedImg.style.clipPath = `inset(0 0 0 ${pct}%)`;
    divider.style.left = `${pct}%`;
  }

  function buildCurve(shift, spread, amp) {
    const pts = [];
    for (let x = 0; x <= 240; x += 8) {
      const t = x / 240;
      const bell1 = Math.exp(-Math.pow((t - (0.28 + shift)) / (0.16 * spread), 2));
      const bell2 = 0.65 * Math.exp(-Math.pow((t - (0.62 + shift * 0.8)) / (0.20 * spread), 2));
      const y = Math.max(4, 62 - (bell1 + bell2) * 34 * amp);
      pts.push(`${x},${y.toFixed(1)}`);
    }
    return `M0,64 L${pts.join(" L")} L240,64 Z`;
  }

  function syncGrade() {
    if (!gradedImg || !expDial || !conDial || !warmDial) return;
    const look = LOOKS[currentLook] || LOOKS.editorial;
    const exp = Number(expDial.value);
    const con = Number(conDial.value);
    const warm = Number(warmDial.value);

    const brightness = (look.bri + exp / 220).toFixed(3);
    const contrast = (look.con + con / 140).toFixed(3);
    const sepia = Math.max(0, look.sep + Math.max(0, warm) / 140).toFixed(3);
    const hue = Math.round(look.hue + (warm < 0 ? warm * 0.45 : -warm * 0.12));
    const saturate = look.sat === 0 ? 0 : Math.max(0.2, look.sat + warm / 260).toFixed(3);

    gradedImg.style.filter = `brightness(${brightness}) contrast(${contrast}) saturate(${saturate}) sepia(${sepia}) hue-rotate(${hue}deg)`;

    if (expVal) expVal.textContent = `${exp >= 0 ? "+" : ""}${(exp / 100).toFixed(2)} EV`;
    if (conVal) conVal.textContent = `${con >= 0 ? "+" : ""}${con}`;
    if (warmVal) warmVal.textContent = `${warm >= 0 ? "+" : ""}${warm}`;

    const shift = exp / 420;
    const spread = 1 - con / 220;
    if (histR) histR.setAttribute("d", buildCurve(shift + warm / 500, spread, 1.05));
    if (histG) histG.setAttribute("d", buildCurve(shift, spread * 1.04, 0.96));
    if (histB) histB.setAttribute("d", buildCurve(shift - warm / 450, spread * 0.96, look.sat === 0 ? 0.95 : 0.88));
  }

  if (slider) {
    slider.addEventListener("input", syncCompare);
    syncCompare();
  }

  lookBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.dataset.look;
      if (!LOOKS[id]) return;
      currentLook = id;
      lookBtns.forEach((b) => b.classList.toggle("is-active", b === btn));
      const look = LOOKS[id];
      if (expDial) expDial.value = String(look.exp);
      if (conDial) conDial.value = String(look.c);
      if (warmDial) warmDial.value = String(look.w);
      if (activeLookLabel) activeLookLabel.textContent = look.label;
      if (loupeRightTag) loupeRightTag.textContent = `GRADED · ${look.label}`;
      syncGrade();
    });
  });

  [expDial, conDial, warmDial].forEach((d) => d?.addEventListener("input", syncGrade));
  resetDials?.addEventListener("click", () => {
    const look = LOOKS[currentLook] || LOOKS.editorial;
    if (expDial) expDial.value = String(look.exp);
    if (conDial) conDial.value = String(look.c);
    if (warmDial) warmDial.value = String(look.w);
    syncGrade();
  });
  syncGrade();


  // Multi-panel studio showcase — names match I AM RAW 1.4.1 section bar
  const PANELS = {
    library: { name: "Library", tip: "Browse, rate, filter" },
    tethered: { name: "Tethered", tip: "Shoot straight into this gallery" },
    cull: { name: "Cull", tip: "Pick the keepers" },
    shape: { name: "Shape", tip: "Crop, rotation, keystone, lens" },
    style: { name: "Style", tip: "Styles, presets, camera look" },
    adjust: { name: "Adjust", tip: "Every adjustment" },
    layers: { name: "Layers", tip: "Layers, masks and the background" },
    retouch: { name: "Retouch", tip: "Skin, eyes, hair" },
    refine: { name: "Refine", tip: "Detail, texture, local work, cleanup" },
    aiedit: { name: "AI Edit", tip: "Edit with the assistant" },
    review: { name: "Review", tip: "See, approve or correct the agent's work" },
    export: { name: "Export", tip: "Deliver finished files" },
  };

  const frame = document.getElementById("loupeFrame");
  const captionName = document.getElementById("panelCaptionName");
  const captionTip = document.getElementById("panelCaptionTip");
  const panelTabs = document.querySelectorAll(".panel-tab");
  let activePanel = "adjust";

  function setPanel(id) {
    if (!PANELS[id]) return;
    activePanel = id;
    panelTabs.forEach((tab) => {
      const on = tab.dataset.panel === id;
      tab.classList.toggle("is-active", on);
      tab.setAttribute("aria-selected", String(on));
    });
    if (frame) frame.dataset.mode = id;
    document.querySelectorAll("[data-canvas]").forEach((el) => {
      el.hidden = el.dataset.canvas !== id;
    });
    document.querySelectorAll("[data-inspector]").forEach((el) => {
      el.hidden = el.dataset.inspector !== id;
    });
    if (captionName) captionName.textContent = PANELS[id].name;
    if (captionTip) captionTip.textContent = PANELS[id].tip;
    if (activeLookLabel && id !== "adjust") activeLookLabel.textContent = PANELS[id].name.toUpperCase();
    if (activeLookLabel && id === "adjust") activeLookLabel.textContent = (LOOKS[currentLook] || LOOKS.editorial).label;
    if (typeof applyPhoto === "function" && PANEL_PHOTO[id] != null) {
      selectedFrame = PANEL_PHOTO[id];
      applyPhoto(selectedFrame);
      renderLibrary();
      renderCull();
    }
  }

  panelTabs.forEach((tab) => tab.addEventListener("click", () => setPanel(tab.dataset.panel)));

  const params = new URLSearchParams(location.search);
  const wanted = params.get("panel") || (location.hash.startsWith("#panel-") ? location.hash.slice(7) : "");
  // panel query applied after photo catalog is ready

  // Shared demo frames
  const FRAMES = [
    { id: "IAM_0842", rating: 5, pick: "pick", label: "", src: "./assets/studio-portrait.webp", lens: "FE 85mm F1.4 GM", aperture: "f/1.4", shutter: "1/250s", iso: "ISO 100", name: "Studio portrait" },
    { id: "IAM_0915", rating: 4, pick: "pick", label: "Blue", src: "./assets/arch-interior.webp", lens: "FE 16-35mm F2.8 GM", aperture: "f/8", shutter: "1/60s", iso: "ISO 100", name: "Architecture" },
    { id: "IAM_1022", rating: 5, pick: "pick", label: "Green", src: "./assets/beauty-closeup.webp", lens: "FE 90mm F2.8 Macro", aperture: "f/2.8", shutter: "1/160s", iso: "ISO 100", name: "Beauty" },
    { id: "IAM_1104", rating: 4, pick: "pick", label: "Yellow", src: "./assets/wedding-golden.webp", lens: "FE 50mm F1.2 GM", aperture: "f/1.2", shutter: "1/500s", iso: "ISO 100", name: "Wedding" },
    { id: "IAM_1208", rating: 3, pick: "", label: "Red", src: "./assets/night-detail.webp", lens: "FE 35mm F1.4 GM", aperture: "f/1.4", shutter: "1/60s", iso: "ISO 3200", name: "Night" },
    { id: "IAM_1310", rating: 5, pick: "pick", label: "Purple", src: "./assets/tether-editorial.webp", lens: "FE 70-200mm F2.8 GM II", aperture: "f/2.8", shutter: "1/200s", iso: "ISO 100", name: "Strobe" },
  ];
  let selectedFrame = 0;
  const PANEL_PHOTO = {
    library: 0,
    tethered: 5,
    cull: 3,
    shape: 1,
    style: 0,
    adjust: 0,
    layers: 2,
    retouch: 2,
    refine: 4,
    aiedit: 5,
    review: 3,
    export: 3,
  };
  let libFilter = "all";

  function frameMeta(f) {
    const bits = [];
    if (f.rating) bits.push("★".repeat(f.rating));
    if (f.pick === "pick") bits.push("Pick");
    if (f.pick === "reject") bits.push("Reject");
    if (f.label) bits.push(f.label);
    return bits.join(" · ") || "Unrated";
  }

  function renderLibrary() {
    const grid = document.getElementById("libGrid");
    if (!grid) return;
    grid.innerHTML = "";
    FRAMES.forEach((f, i) => {
      if (libFilter === "rated" && !f.rating) return;
      if (libFilter === "picked" && f.pick !== "pick") return;
      const b = document.createElement("button");
      b.type = "button";
      b.className = "lib-cell" + (i === selectedFrame ? " is-selected" : "");
      b.innerHTML = '<img src="' + f.src + '" alt="' + f.name + '" /><span>' + f.id + " · " + frameMeta(f) + "</span>";
      b.addEventListener("click", () => { selectedFrame = i; applyPhoto(i); renderLibrary(); renderCull(); });
      grid.appendChild(b);
    });
  }

  function renderCull() {
    const strip = document.getElementById("cullStrip");
    const readout = document.getElementById("cullReadout");
    const f = FRAMES[selectedFrame];
    if (readout && f) readout.textContent = f.id + ".ARW · " + frameMeta(f);
    if (!strip) return;
    strip.innerHTML = "";
    FRAMES.forEach((fr, i) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = i === selectedFrame ? "is-selected" : "";
      b.setAttribute("aria-label", fr.id);
      b.innerHTML = '<img src="' + fr.src + '" alt="' + fr.name + '" />';
      b.addEventListener("click", () => { selectedFrame = i; applyPhoto(i); renderCull(); renderLibrary(); syncStars(); });
      strip.appendChild(b);
    });
    syncStars();
  }

  function syncStars() {
    const f = FRAMES[selectedFrame];
    document.querySelectorAll("#starRow [data-star]").forEach((b) => {
      b.classList.toggle("is-on", Number(b.dataset.star) <= (f?.rating || 0));
    });
    document.querySelectorAll("[data-label]").forEach((b) => {
      b.classList.toggle("is-on", b.dataset.label === f?.label);
    });
  }

  document.querySelectorAll("[data-lib-filter]").forEach((btn) => {
    btn.addEventListener("click", () => {
      libFilter = btn.dataset.libFilter;
      document.querySelectorAll("[data-lib-filter]").forEach((b) => b.classList.toggle("is-active", b === btn));
      renderLibrary();
    });
  });
  document.querySelectorAll("[data-lib-rate]").forEach((btn) => {
    btn.addEventListener("click", () => {
      FRAMES[selectedFrame].rating = Number(btn.dataset.libRate);
      renderLibrary();
      renderCull();
    });
  });
  document.querySelectorAll("#starRow [data-star]").forEach((btn) => {
    btn.addEventListener("click", () => {
      FRAMES[selectedFrame].rating = Number(btn.dataset.star);
      renderCull();
      renderLibrary();
    });
  });
  document.getElementById("cullPick")?.addEventListener("click", () => {
    FRAMES[selectedFrame].pick = "pick";
    renderCull(); renderLibrary();
  });
  document.getElementById("cullReject")?.addEventListener("click", () => {
    FRAMES[selectedFrame].pick = "reject";
    renderCull(); renderLibrary();
  });
  document.querySelectorAll("[data-label]").forEach((btn) => {
    btn.addEventListener("click", () => {
      FRAMES[selectedFrame].label = btn.dataset.label;
      renderCull(); renderLibrary();
    });
  });
  document.addEventListener("keydown", (e) => {
    if (activePanel !== "cull") return;
    if (e.target && ["INPUT", "TEXTAREA"].includes(e.target.tagName)) return;
    const f = FRAMES[selectedFrame];
    if (e.key >= "1" && e.key <= "5") f.rating = Number(e.key);
    else if (e.key === "0") f.rating = 0;
    else if (e.key === "p" || e.key === "P") f.pick = "pick";
    else if (e.key === "x" || e.key === "X") f.pick = "reject";
    else if (e.key === "6") f.label = "Red";
    else if (e.key === "7") f.label = "Yellow";
    else if (e.key === "8") f.label = "Green";
    else if (e.key === "9") f.label = "Blue";
    else if (e.key === "u" || e.key === "U") f.label = "Purple";
    else return;
    renderCull(); renderLibrary();
  });
  renderLibrary();
  renderCull();


  function applyPhoto(index) {
    const f = FRAMES[index];
    if (!f) return;
    const panel = activePanel;
    const setSrc = (el) => { if (el) el.src = f.src; };
    if (panel === "adjust") {
      document.querySelectorAll(".adjust-only.loupe-img").forEach(setSrc);
    } else if (panel === "tethered") setSrc(document.getElementById("tetherImg"));
    else if (panel === "cull") setSrc(document.getElementById("cullHero"));
    else if (panel === "shape") setSrc(document.getElementById("shapeImg"));
    else if (panel === "style") setSrc(document.getElementById("styleImg"));
    else if (panel === "layers") setSrc(document.getElementById("layersImg"));
    else if (panel === "retouch") {
      setSrc(document.getElementById("retouchBefore"));
      setSrc(document.getElementById("retouchAfter"));
    } else if (panel === "refine") setSrc(document.getElementById("refineImg"));
    else if (panel === "aiedit") setSrc(document.getElementById("aiImg"));
    else if (panel === "review") setSrc(document.getElementById("reviewImg"));
    else if (panel === "export") setSrc(document.getElementById("exportImg"));

    const title = document.querySelector(".window-title span:nth-child(2)");
    if (title) title.textContent = f.id + ".ARW";
    const lens = document.getElementById("exifLens");
    const aperture = document.getElementById("exifAperture");
    const shutter = document.getElementById("exifShutter");
    const iso = document.getElementById("exifIso");
    if (lens) lens.textContent = f.lens;
    if (aperture) aperture.textContent = f.aperture;
    if (shutter) shutter.textContent = f.shutter;
    if (iso) iso.textContent = f.iso;
    const side = document.querySelector("#exportCard strong");
    if (side) side.textContent = f.id + ".xmp";
    const readout = document.getElementById("cullReadout");
    if (readout) readout.textContent = f.id + ".ARW · " + frameMeta(f);
    renderSwitcher();
  }

  function renderSwitcher() {
    const bar = document.getElementById("photoSwitcher");
    if (!bar) return;
    bar.hidden = activePanel === "library";
    bar.innerHTML = "";
    FRAMES.forEach((f, i) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "photo-pill" + (i === selectedFrame ? " is-active" : "");
      b.setAttribute("aria-label", f.name);
      b.innerHTML = '<img src="' + f.src + '" alt="" /><span>' + f.name + "</span>";
      b.addEventListener("click", () => {
        selectedFrame = i;
        applyPhoto(i);
        renderLibrary();
        renderCull();
      });
      bar.appendChild(b);
    });
  }

  // Tethered
  let tetherOn = false;
  let tetherCount = 0;
  const tetherStart = document.getElementById("tetherStart");
  const tetherShot = document.getElementById("tetherShot");
  const tetherLog = document.getElementById("tetherLog");
  const tetherLive = document.getElementById("tetherLive");
  const tetherBadge = document.getElementById("tetherBadge");
  const tetherState = document.getElementById("tetherState");
  tetherStart?.addEventListener("click", () => {
    tetherOn = !tetherOn;
    tetherStart.textContent = tetherOn ? "Stop Tethering" : "Start Tethering";
    if (tetherShot) tetherShot.disabled = !tetherOn;
    if (tetherLive) {
      tetherLive.textContent = tetherOn ? "LIVE" : "STANDBY";
      tetherLive.classList.toggle("is-live", tetherOn);
    }
    if (tetherBadge) tetherBadge.textContent = tetherOn ? "Camera connected · waiting for a shot" : "Camera not started";
    if (tetherState) tetherState.textContent = tetherOn ? "LIVE" : "NOT STARTED";
  });
  tetherShot?.addEventListener("click", () => {
    if (!tetherOn) return;
    tetherCount += 1;
    const name = "IAM_09" + String(tetherCount).padStart(2, "0") + ".ARW";
    const copied = document.getElementById("tetherApply")?.checked;
    if (tetherLog) {
      if (tetherCount === 1) tetherLog.innerHTML = "";
      const li = document.createElement("li");
      li.textContent = name + (copied ? " · last edit copied" : " · arrived");
      tetherLog.prepend(li);
    }
    if (tetherBadge) tetherBadge.textContent = name + " arrived";
  });

  // Shape
  const rotDial = document.getElementById("rotDial");
  const keyDial = document.getElementById("keyDial");
  const cropDial = document.getElementById("cropDial");
  const shapeImg = document.getElementById("shapeImg");
  const cropBox = document.getElementById("cropBox");
  function syncShape() {
    const rot = Number(rotDial?.value || 0);
    const key = Number(keyDial?.value || 0);
    const crop = Number(cropDial?.value || 100);
    const rotVal = document.getElementById("rotVal");
    const keyVal = document.getElementById("keyVal");
    const cropVal = document.getElementById("cropVal");
    if (rotVal) rotVal.textContent = (rot > 0 ? "+" : "") + rot.toFixed(1) + "°";
    if (keyVal) keyVal.textContent = String(key);
    if (cropVal) cropVal.textContent = crop + "%";
    const lens = document.getElementById("lensToggle")?.checked;
    if (shapeImg) {
      shapeImg.style.transform = "perspective(700px) rotate(" + rot + "deg) rotateY(" + (key * 1.6) + "deg) skewY(" + (key * 0.35) + "deg) scale(" + (lens ? 1.12 : 1.06) + ")";
    }
    if (cropBox) {
      const inset = (100 - crop) / 2;
      cropBox.style.inset = (12 + inset) + "% " + (16 + inset) + "%";
      cropBox.style.display = document.getElementById("guidesToggle")?.checked === false ? "none" : "";
    }
  }
  [rotDial, keyDial, cropDial].forEach((d) => d?.addEventListener("input", syncShape));
  document.getElementById("lensToggle")?.addEventListener("change", syncShape);
  document.getElementById("guidesToggle")?.addEventListener("change", syncShape);
  syncShape();

  // Style
  const STYLES = {
    base: { tag: "BASE CHARACTERISTICS", filter: "none" },
    match: { tag: "MATCH LOOK", filter: "contrast(1.08) saturate(1.12) sepia(0.12)" },
    bw: { tag: "BLACK & WHITE", filter: "grayscale(1) contrast(1.18)" },
    neg: { tag: "FILM NEGATIVE", filter: "invert(1) hue-rotate(180deg)" },
  };
  document.querySelectorAll("[data-style]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const s = STYLES[btn.dataset.style];
      if (!s) return;
      document.querySelectorAll("[data-style]").forEach((b) => b.classList.toggle("is-active", b === btn));
      const img = document.getElementById("styleImg");
      const tag = document.getElementById("styleTag");
      if (img) img.style.filter = s.filter;
      if (tag) tag.textContent = s.tag;
    });
  });

  // Flash Lighting on Adjust
  const flashDial = document.getElementById("flashDial");
  const skinMatchDial = document.getElementById("skinMatchDial");
  function syncFlash() {
    const flash = Number(flashDial?.value || 0);
    const skin = Number(skinMatchDial?.value || 100);
    const flashVal = document.getElementById("flashVal");
    const skinMatchVal = document.getElementById("skinMatchVal");
    if (flashVal) flashVal.textContent = (flash >= 0 ? "+" : "") + (flash / 100).toFixed(2);
    if (skinMatchVal) skinMatchVal.textContent = skin + "%";
    if (!gradedImg) return;
    const base = gradedImg.style.filter || "";
    gradedImg.style.filter = base.replace(/\s*brightness\([^)]*\)\s*$/, "") + " brightness(" + (1 + flash / 70).toFixed(3) + ") contrast(" + (1 + flash / 220).toFixed(3) + ")";
  }
  flashDial?.addEventListener("input", () => { syncGrade(); syncFlash(); });
  skinMatchDial?.addEventListener("input", syncFlash);

  // Layers
  function syncLayers() {
    const img = document.getElementById("layersImg");
    const op = Number(document.getElementById("layerOp")?.value || 100);
    const opVal = document.getElementById("layerOpVal");
    if (opVal) opVal.textContent = op + "%";
    const skinOn = document.querySelector('[data-layer="skin"]')?.classList.contains("is-on");
    const bgOn = document.querySelector('[data-layer="bg"]')?.classList.contains("is-on");
    if (img) {
      img.style.opacity = String(bgOn ? 1 : 0.28);
      img.style.filter = skinOn ? "contrast(" + (1 + op / 400).toFixed(3) + ")" : "saturate(0.7)";
    }
    const hairOn = document.querySelector('[data-layer="hair"]')?.classList.contains("is-on");
    const skinMask = document.getElementById("maskSkin");
    const hairMask = document.getElementById("maskHair");
    const bgMask = document.getElementById("maskBg");
    if (skinMask) { skinMask.style.opacity = skinOn ? String(0.9 * op / 100) : "0"; }
    if (hairMask) { hairMask.style.opacity = hairOn ? String(0.85 * op / 100) : "0"; }
    if (bgMask) { bgMask.style.opacity = bgOn ? "0" : "0.55"; }
  }
  document.querySelectorAll("[data-layer]").forEach((row) => {
    row.addEventListener("click", () => {
      row.classList.toggle("is-on");
      syncLayers();
    });
  });
  document.getElementById("layerOp")?.addEventListener("input", syncLayers);
  syncLayers();

  // Retouch
  const retouchSlider = document.getElementById("retouchSlider");
  const retouchAfter = document.getElementById("retouchAfter");
  const retouchDivider = document.getElementById("retouchDivider");
  function syncRetouchSplit() {
    if (!retouchSlider || !retouchAfter || !retouchDivider) return;
    const pct = Number(retouchSlider.value);
    retouchAfter.style.clipPath = "inset(0 0 0 " + pct + "%)";
    retouchDivider.style.left = pct + "%";
  }
  function syncRetouch() {
    const master = Number(document.getElementById("masterDial")?.value || 0) / 100;
    const skin = Number(document.getElementById("skinDial")?.value || 0) / 100;
    const hair = Number(document.getElementById("hairDial")?.value || 0) / 100;
    const makeup = document.getElementById("makeupKeep")?.checked;
    const eyes = document.getElementById("eyesEven")?.checked;
    const set = (id, text) => { const el = document.getElementById(id); if (el) el.textContent = text; };
    set("masterVal", Math.round(master * 100) + "%");
    set("skinVal", String(Math.round(skin * 100)));
    set("hairVal", String(Math.round(hair * 100)));
    if (retouchAfter) {
      const smooth = 1 + skin * master * 0.08;
      const bright = 1 + skin * master * 0.06 + (eyes ? 0.04 : 0);
      const sat = makeup ? 1.04 : 0.98;
      retouchAfter.style.filter = "brightness(" + (bright + 0.1).toFixed(3) + ") contrast(" + (0.82 + hair * 0.05).toFixed(3) + ") saturate(" + sat + ") blur(" + (0.8 + skin * master * 2.2).toFixed(2) + "px)";
    }
    syncRetouchSplit();
  }
  retouchSlider?.addEventListener("input", syncRetouchSplit);
  ["masterDial", "skinDial", "hairDial"].forEach((id) => document.getElementById(id)?.addEventListener("input", syncRetouch));
  document.getElementById("makeupKeep")?.addEventListener("change", syncRetouch);
  document.getElementById("eyesEven")?.addEventListener("change", syncRetouch);
  syncRetouch();

  // Refine
  function syncRefine() {
    const sharp = Number(document.getElementById("sharpDial")?.value || 0);
    const noise = Number(document.getElementById("noiseDial")?.value || 0);
    const grain = Number(document.getElementById("grainDial")?.value || 0);
    const spot = document.getElementById("spotToggle")?.checked;
    const set = (id, text) => { const el = document.getElementById(id); if (el) el.textContent = text; };
    set("sharpVal", String(sharp));
    set("noiseVal", String(noise));
    set("grainVal", String(grain));
    const img = document.getElementById("refineImg");
    if (img) {
      img.style.filter = "contrast(" + (1 + sharp / 70).toFixed(3) + ") saturate(" + (1 - noise / 180).toFixed(3) + ") blur(" + (noise / 90).toFixed(2) + "px)" + (spot ? " brightness(1.08)" : "");
    }
    const grainLayer = document.getElementById("grainLayer");
    if (grainLayer) grainLayer.style.opacity = String(Math.min(0.85, grain / 70));
  }
  ["sharpDial", "noiseDial", "grainDial"].forEach((id) => document.getElementById(id)?.addEventListener("input", syncRefine));
  document.getElementById("spotToggle")?.addEventListener("change", syncRefine);
  syncRefine();

  // AI Edit — provider selector + agentic sample prompts
  let provider = "Claude";
  const providerNote = document.getElementById("providerNote");
  const aiProviderTag = document.getElementById("aiProviderTag");
  function syncProvider() {
    const note = provider === "Prepaid Credits"
      ? "Prepaid Credits · optional I AM RAW credits · no API key"
      : provider + " · your subscription · $0 markup";
    if (providerNote) providerNote.textContent = note;
    if (aiProviderTag) aiProviderTag.textContent = provider.toUpperCase();
  }
  document.querySelectorAll("[data-provider]").forEach((btn) => {
    btn.addEventListener("click", () => {
      provider = btn.dataset.provider;
      document.querySelectorAll("[data-provider]").forEach((b) => b.classList.toggle("is-active", b === btn));
      syncProvider();
    });
  });
  syncProvider();

  function paintAiHist(shift, spread) {
    const draw = (s, amp) => {
      const pts = [];
      for (let x = 0; x <= 240; x += 8) {
        const t = x / 240;
        const bell1 = Math.exp(-Math.pow((t - (0.28 + s)) / (0.16 * spread), 2));
        const bell2 = 0.65 * Math.exp(-Math.pow((t - (0.62 + s * 0.8)) / (0.2 * spread), 2));
        const y = Math.max(4, 62 - (bell1 + bell2) * 34 * amp);
        pts.push(x + "," + y.toFixed(1));
      }
      return "M0,64 L" + pts.join(" L") + " L240,64 Z";
    };
    document.getElementById("aiHistR")?.setAttribute("d", draw(shift + 0.03, 1.05));
    document.getElementById("aiHistG")?.setAttribute("d", draw(shift, 0.96));
    document.getElementById("aiHistB")?.setAttribute("d", draw(shift - 0.03, 0.88));
  }
  paintAiHist(0, 1);

  const PROMPTS = {
    relight: {
      photo: 5,
      tag: "SOFT STUDIO FLASH",
      loupe: "Loupe · Flash Lighting + shadow lift",
      filter: "brightness(1.12) contrast(1.04) saturate(1.03)",
      shift: 0.08,
      steps: ["Flash Lighting · measure flash and ambient separately", "Exposure · lift shadows", "Retouch · keep skin texture", "Write adjustments to the XMP sidecar"],
    },
    grade: {
      photo: 3,
      tag: "EDITORIAL P3 · SET",
      loupe: "Loupe · editorial P3 matched across the set",
      filter: "contrast(1.1) saturate(1.08) brightness(1.03)",
      shift: 0.04,
      steps: ["Style · Match Look", "Styles & Presets · editorial P3", "Apply the look across the selected set", "Original RAW stays bit-identical"],
    },
    skin: {
      photo: 2,
      tag: "SKIN · PORES KEPT",
      loupe: "Loupe · skin retouch, pores kept, flyaways tamed",
      filter: "brightness(1.05) contrast(1.03) saturate(1.02)",
      shift: 0.03,
      steps: ["Retouch · analyse skin, eyes, hair", "Skin · even tone, keep natural pores", "Hair · tame flyaways", "Nothing written until Retouch is confirmed"],
    },
    cull: {
      photo: 3,
      tag: "SELECTS · 4–5★",
      loupe: "Loupe · soft frames flagged, selects rated 4–5★",
      filter: "contrast(1.06)",
      shift: 0.01,
      steps: ["Cull · score focus on faces", "Flag out-of-focus frames", "Rate selects 4–5 stars", "Ratings saved to XMP · no files deleted"],
    },
    deliver: {
      photo: 1,
      tag: "GALLERY + PRINT",
      loupe: "Loupe · watermarked gallery and print export ready",
      filter: "contrast(1.05) saturate(1.04)",
      shift: 0.02,
      steps: ["Export · watermark the client set", "Export Client Proofing Gallery", "Print · 300 DPI Display P3", "Original SHA-256 unchanged"],
    },
  };

  document.querySelectorAll("[data-prompt]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const spec = PROMPTS[btn.dataset.prompt];
      const trace = document.getElementById("agentTrace");
      if (!spec || !trace) return;
      document.querySelectorAll("[data-prompt]").forEach((b) => b.classList.toggle("is-active", b === btn));
      trace.innerHTML = "";
      const route = provider === "Prepaid Credits"
        ? "Prepaid Credits · I AM RAW credits wallet"
        : provider + " · connected subscription";
      const lines = [route, ...spec.steps.map((s, i) => (i + 1) + ". " + s)];
      lines.forEach((line, i) => {
        window.setTimeout(() => {
          const li = document.createElement("li");
          li.textContent = line;
          trace.appendChild(li);
          if (i === lines.length - 1) {
            const img = document.getElementById("aiImg");
            const tag = document.getElementById("aiTag");
            const loupe = document.getElementById("aiLoupeNote");
            if (typeof spec.photo === "number") {
              selectedFrame = spec.photo;
              applyPhoto(selectedFrame);
            }
            if (img) img.style.filter = spec.filter;
            if (tag) tag.textContent = spec.tag;
            if (loupe) loupe.textContent = spec.loupe;
            paintAiHist(spec.shift, 1);
          }
        }, window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : i * 260);
      });
    });
  });

  // Review
  const reviewImg = document.getElementById("reviewImg");
  const reviewStamp = document.getElementById("reviewStamp");
  if (reviewImg) reviewImg.style.filter = "brightness(1.08) contrast(1.04)";
  document.getElementById("reviewApprove")?.addEventListener("click", () => {
    if (reviewStamp) reviewStamp.textContent = "APPROVED";
    if (reviewImg) reviewImg.style.filter = "brightness(1.08) contrast(1.06) saturate(1.05)";
  });
  document.getElementById("reviewCorrect")?.addEventListener("click", () => {
    if (reviewStamp) reviewStamp.textContent = "CORRECTED · BACK TO ADJUST";
    if (reviewImg) reviewImg.style.filter = "none";
    const proposal = document.getElementById("reviewProposal");
    if (proposal) proposal.textContent = "Corrected: shadows returned closer to the original.";
  });

  // Export
  document.querySelectorAll("[data-recipe]").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("[data-recipe]").forEach((b) => b.classList.toggle("is-active", b === btn));
      const line = document.getElementById("exportRecipeLine");
      if (line) line.textContent = btn.dataset.recipe;
    });
  });

  if (wanted && PANELS[wanted]) setPanel(wanted);
  else { applyPhoto(selectedFrame); renderLibrary(); renderCull(); }

  // Scroll reveal (GPU transform/opacity only, once: true)
  const reveals = document.querySelectorAll(".reveal");
  if ("IntersectionObserver" in window && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.1, rootMargin: "0px 0px -24px 0px" }
    );
    reveals.forEach((el) => observer.observe(el));
  } else {
    reveals.forEach((el) => el.classList.add("is-visible"));
  }
})();
