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
    editorial: { label: "EDITORIAL P3", sat: 1.06, con: 1.06, bri: 1.02, sep: 0.02, hue: 0, exp: 0.15, c: 12, w: 4 },
    tungsten:  { label: "WARM TUNGSTEN", sat: 1.12, con: 1.08, bri: 1.03, sep: 0.16, hue: -4, exp: 0.18, c: 16, w: 18 },
    silver:    { label: "SILVER B&W", sat: 0.0,  con: 1.24, bri: 1.04, sep: 0.04, hue: 0, exp: 0.10, c: 28, w: 0 },
    cinema:    { label: "CLEAN CINEMA", sat: 0.94, con: 1.12, bri: 1.0,  sep: 0.06, hue: 6, exp: 0.08,  c: 18, w: -6 },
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

    const bri = Number(document.getElementById("briDial")?.value || 0);
    const sat = Number(document.getElementById("satDial")?.value || 1);
    const vib = Number(document.getElementById("vibDial")?.value || 0);
    const tint = Number(document.getElementById("tintDial")?.value || 0);
    const hi = Number(document.getElementById("hiDial")?.value || 0);
    const sh = Number(document.getElementById("shDial")?.value || 0);
    const brightness = (look.bri + exp / 2.2 + bri / 280 + sh * 0.18 - hi * 0.12).toFixed(3);
    const contrast = (look.con + con / 140).toFixed(3);
    const sepia = Math.max(0, look.sep + Math.max(0, warm) / 9000).toFixed(3);
    const hue = Math.round(look.hue + (warm < 0 ? warm * 0.012 : -warm * 0.004) + tint * 0.08);
    const saturate = look.sat === 0 ? 0 : Math.max(0, look.sat * sat + vib / 220 + warm / 12000).toFixed(3);

    gradedImg.style.filter = `brightness(${brightness}) contrast(${contrast}) saturate(${saturate}) sepia(${sepia}) hue-rotate(${hue}deg)`;

    if (expVal) expVal.textContent = `${exp >= 0 ? "+" : ""}${exp.toFixed(2)} EV`;
    if (conVal) conVal.textContent = `${con >= 0 ? "+" : ""}${con}`;
    if (warmVal) warmVal.textContent = `${warm >= 0 ? "+" : ""}${Math.round(warm)} K`;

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

  [expDial, conDial, warmDial, document.getElementById("briDial"), document.getElementById("satDial"), document.getElementById("vibDial"), document.getElementById("tintDial"), document.getElementById("hiDial"), document.getElementById("shDial"), document.getElementById("whiteDial"), document.getElementById("blackDial")].forEach((d) => d?.addEventListener("input", syncGrade));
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
    { id: "IAM_0842", rating: 5, pick: "pick", label: "", src: "./assets/studio-portrait.webp", before: "./assets/rf/studio-portrait-before.webp", lens: "FE 85mm F1.4 GM", aperture: "f/1.4", shutter: "1/250s", iso: "ISO 100", name: "Studio portrait" },
    { id: "IAM_0915", rating: 4, pick: "pick", label: "Blue", src: "./assets/arch-interior.webp", lens: "FE 16-35mm F2.8 GM", aperture: "f/8", shutter: "1/60s", iso: "ISO 100", name: "Architecture" },
    { id: "IAM_1022", rating: 5, pick: "pick", label: "Green", src: "./assets/beauty-closeup.webp", before: "./assets/rf/beauty-closeup-before.webp", lens: "FE 90mm F2.8 Macro", aperture: "f/2.8", shutter: "1/160s", iso: "ISO 100", name: "Beauty" },
    { id: "IAM_1104", rating: 4, pick: "pick", label: "Yellow", src: "./assets/wedding-golden.webp", before: "./assets/rf/wedding-golden-before.webp", lens: "FE 50mm F1.2 GM", aperture: "f/1.2", shutter: "1/500s", iso: "ISO 100", name: "Wedding" },
    { id: "IAM_1208", rating: 3, pick: "", label: "Red", src: "./assets/night-detail.webp", lens: "FE 35mm F1.4 GM", aperture: "f/1.4", shutter: "1/60s", iso: "ISO 3200", name: "Night" },
    { id: "IAM_1310", rating: 5, pick: "pick", label: "Purple", src: "./assets/fashion-editorial.webp", before: "./assets/rf/fashion-editorial-before.webp", lens: "EXIF not embedded", aperture: "—", shutter: "—", iso: "—", name: "High fashion" },
    { id: "IAM_1406", rating: 4, pick: "pick", label: "Blue", src: "./assets/swimwear-editorial.webp", before: "./assets/rf/swimwear-editorial-before.webp", lens: "EXIF not embedded", aperture: "—", shutter: "—", iso: "—", name: "Swimwear" },
    { id: "IAM_1512", rating: 5, pick: "pick", label: "Green", src: "./assets/rf/bridal-gown.webp", before: "./assets/rf/bridal-gown-before.webp", lens: "EXIF not embedded", aperture: "—", shutter: "—", iso: "—", name: "Bridal gown" },
    { id: "IAM_1608", rating: 4, pick: "pick", label: "Yellow", src: "./assets/rf/gold-fashion.webp", before: "./assets/rf/gold-fashion-before.webp", lens: "EXIF not embedded", aperture: "—", shutter: "—", iso: "—", name: "Gold fashion" },
    { id: "IAM_1714", rating: 5, pick: "pick", label: "", src: "./assets/rf/natural-light.webp", before: "./assets/rf/natural-light-before.webp", lens: "EXIF not embedded", aperture: "—", shutter: "—", iso: "—", name: "Natural light" },
    { id: "IAM_1820", rating: 4, pick: "pick", label: "Red", src: "./assets/rf/pink-brick.webp", lens: "EXIF not embedded", aperture: "—", shutter: "—", iso: "—", name: "Pink brick" },
    { id: "IAM_1902", rating: 3, pick: "", label: "Green", src: "./assets/rf/tall-grass.webp", before: "./assets/rf/tall-grass-before.webp", lens: "EXIF not embedded", aperture: "—", shutter: "—", iso: "—", name: "Tall grass" },
    { id: "IAM_2016", rating: 5, pick: "pick", label: "Blue", src: "./assets/rf/striped-fashion.webp", lens: "EXIF not embedded", aperture: "—", shutter: "—", iso: "—", name: "Striped fashion" },
    { id: "IAM_2104", rating: 4, pick: "pick", label: "", src: "./assets/rf/smiling-bride.webp", lens: "EXIF not embedded", aperture: "—", shutter: "—", iso: "—", name: "Smiling bride" },
    { id: "IAM_2210", rating: 4, pick: "pick", label: "Purple", src: "./assets/rf/studio-man.webp", lens: "EXIF not embedded", aperture: "—", shutter: "—", iso: "—", name: "Studio portrait" },
    { id: "IAM_2308", rating: 5, pick: "pick", label: "Yellow", src: "./assets/rf/prairie.webp", lens: "EXIF not embedded", aperture: "—", shutter: "—", iso: "—", name: "Prairie" },
    { id: "IAM_2412", rating: 5, pick: "pick", label: "Blue", src: "./assets/rf/interior-kitchen.webp", before: "./assets/rf/interior-kitchen-before.webp", lens: "EXIF not embedded", aperture: "—", shutter: "—", iso: "—", name: "Interior kitchen" },
    { id: "IAM_2506", rating: 4, pick: "pick", label: "Green", src: "./assets/rf/interior-living.webp", before: "./assets/rf/interior-living-before.webp", lens: "EXIF not embedded", aperture: "—", shutter: "—", iso: "—", name: "Interior living room" },
    { id: "IAM_2610", rating: 4, pick: "pick", label: "", src: "./assets/rf/interior-dining.webp", before: "./assets/rf/interior-dining-before.webp", lens: "EXIF not embedded", aperture: "—", shutter: "—", iso: "—", name: "Interior dining" },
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
      const raw = document.querySelector(".loupe-raw");
      const graded = document.getElementById("loupeGraded");
      if (raw) raw.src = f.before || f.src;
      if (graded) graded.src = f.src;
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

  // Before/after split: drag, click-to-jump, touch, and keyboard.
  function bindSplit(range, apply) {
    if (!range || range.dataset.splitBound) return;
    range.dataset.splitBound = "1";
    const setFromX = (clientX) => {
      const rect = range.getBoundingClientRect();
      if (!rect.width) return;
      const min = Number(range.min);
      const max = Number(range.max);
      const t = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
      range.value = String(Math.round(min + t * (max - min)));
      apply();
    };
    let dragging = false;
    range.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      dragging = true;
      try { range.setPointerCapture(e.pointerId); } catch {}
      range.focus({ preventScroll: true });
      setFromX(e.clientX);
    });
    range.addEventListener("pointermove", (e) => {
      if (!dragging) return;
      setFromX(e.clientX);
    });
    const stop = () => { dragging = false; };
    range.addEventListener("pointerup", stop);
    range.addEventListener("pointercancel", stop);
    range.addEventListener("input", apply);
  }
  bindSplit(document.getElementById("compareSlider"), syncCompare);
  bindSplit(document.getElementById("retouchSlider"), syncRetouchSplit);


})();



  // 1.4.1 Auto Adjust, Auto WB, Flash Lighting, Skin Retouch
  (function mirror141() {
    const graded = document.getElementById("loupeGraded");
    const fmt = (n, d = 0) => (n > 0 ? "+" : "") + Number(n).toFixed(d);
    function setOut(id, text) { const el = document.getElementById(id); if (el) el.textContent = text; }
    function val(id, fallback = 0) { const el = document.getElementById(id); return el ? Number(el.value) : fallback; }
    function setVal(id, v) { const el = document.getElementById(id); if (el) el.value = String(v); }

    function paintAdjustReadouts() {
      setOut("expDialVal", fmt(val("expDial"), 2) + " EV");
      setOut("conVal", fmt(val("conDial")));
      setOut("briDialVal", fmt(val("briDial")));
      setOut("satDialVal", val("satDial").toFixed(2));
      setOut("vibDialVal", fmt(val("vibDial")));
      setOut("warmVal", fmt(val("warmDial")) + " K");
      setOut("tintDialVal", fmt(val("tintDial")));
      setOut("hiDialVal", fmt(val("hiDial"), 2));
      setOut("shDialVal", fmt(val("shDial"), 2));
      setOut("whiteDialVal", fmt(val("whiteDial")));
      setOut("blackDialVal", fmt(val("blackDial")));
      setOut("lvlBlackVal", String(Math.round(val("lvlBlack"))));
      setOut("lvlWhiteVal", String(Math.round(val("lvlWhite", 100))));
    }
    ["expDial","conDial","briDial","satDial","vibDial","warmDial","tintDial","hiDial","shDial","whiteDial","blackDial","lvlBlack","lvlWhite"].forEach((id) => {
      document.getElementById(id)?.addEventListener("input", () => { paintAdjustReadouts(); if (typeof syncGrade === "function") syncGrade(); });
    });
    document.querySelectorAll(".app-mirror input[type=range]").forEach((el) => {
      el.addEventListener("dblclick", () => {
        if (el.dataset.default != null) { el.value = el.dataset.default; el.dispatchEvent(new Event("input", { bubbles: true })); }
      });
    });

    function samplePixels() {
      const img = document.querySelector(".loupe-raw") || graded;
      if (!img || !img.naturalWidth) return null;
      const c = document.createElement("canvas");
      const w = 96, h = 54;
      c.width = w; c.height = h;
      const ctx = c.getContext("2d", { willReadFrequently: true });
      try { ctx.drawImage(img, 0, 0, w, h); } catch (e) { return null; }
      const data = ctx.getImageData(0, 0, w, h).data;
      const px = [];
      for (let i = 0; i < data.length; i += 4) px.push([data[i] / 255, data[i + 1] / 255, data[i + 2] / 255]);
      return px;
    }
    const luma = (p) => 0.2126 * p[0] + 0.7152 * p[1] + 0.0722 * p[2];
    function autoExposure(px) {
      const lum = px.map(luma).filter((v) => v > 1e-5).sort((a, b) => a - b);
      if (lum.length < 100) return null;
      const lo = Math.floor(lum.length / 50), hi = lum.length - Math.floor(lum.length / 50);
      let sum = 0;
      for (let i = lo; i < hi; i++) sum += Math.log(lum[i]);
      const logAvg = Math.exp(sum / (hi - lo));
      let ev = Math.log2(0.18 / logAvg);
      const peaks = px.map((p) => Math.max(p[0], p[1], p[2])).sort((a, b) => a - b);
      const p995 = peaks[Math.min(peaks.length - 1, Math.floor(peaks.length * 0.995))];
      if (p995 > 1e-4) ev = Math.min(ev, Math.max(0, Math.log2(1 / p995)));
      return Math.round(Math.min(1.5, Math.max(-1.5, ev)) * 100) / 100;
    }
    function autoDR(px, ev) {
      const k = Math.pow(2, ev), n = Math.max(1, px.length);
      const deep = px.filter((p) => luma(p) * k < 0.01).length / n;
      const hot = px.filter((p) => Math.max(p[0], p[1], p[2]) * k > 0.9).length / n;
      const s = deep > 0.02 ? Math.min(0.5, deep * 2) : 0;
      const h = hot > 0.01 ? Math.min(0.5, hot * 4 + 0.1) : 0;
      return { shadows: Math.round(s * 100) / 100, highlights: Math.round(h * 100) / 100 };
    }
    function autoWB(px) {
      let r = 0, g = 0, b = 0, n = 0;
      px.forEach((p) => {
        const mx = Math.max(p[0], p[1], p[2]), mn = Math.min(p[0], p[1], p[2]);
        if (mx > 0.12 && mx < 0.92 && mx - mn < 0.12) { r += p[0]; g += p[1]; b += p[2]; n++; }
      });
      if (n < 8) return null;
      r /= n; g /= n; b /= n;
      const warmth = Math.round(Math.max(-1500, Math.min(1500, (b - r) * 1800)));
      const tint = Math.round(Math.max(-80, Math.min(80, ((r + b) / 2 - g) * 220)));
      return { warmth, tint };
    }

    function runAutoAdjust() {
      const on = new Set([...document.querySelectorAll("[data-auto-part]:checked")].map((el) => Number(el.dataset.autoPart)));
      const status = document.getElementById("autoAdjustStatus");
      if (!on.size) { if (status) status.textContent = "Auto Adjust: nothing ticked in the ⚙ menu."; return; }
      const px = samplePixels();
      const done = [];
      if (on.has(0)) {
        const wb = px && autoWB(px);
        if (wb) { setVal("warmDial", wb.warmth); setVal("tintDial", wb.tint); done.push("White Balance"); }
      }
      let ev = val("expDial");
      if (on.has(1)) {
        const next = px && autoExposure(px);
        if (next != null) { ev = next; setVal("expDial", next); done.push("Exposure"); }
      }
      if (on.has(2) && px) {
        const d = autoDR(px, ev);
        setVal("shDial", d.shadows);
        setVal("hiDial", -d.highlights);
        done.push("High Dynamic Range");
      }
      if (on.has(3) && px) {
        const lum = px.map(luma).sort((a, b) => a - b);
        setVal("lvlBlack", Math.round(lum[Math.floor(lum.length * 0.01)] * 100));
        setVal("lvlWhite", Math.round(lum[Math.floor(lum.length * 0.99)] * 100));
        done.push("Levels");
      }
      if (on.has(4)) done.push("Rotation");
      if (on.has(5)) done.push("Keystone");
      paintAdjustReadouts();
      document.getElementById("expDial")?.dispatchEvent(new Event("input"));
      if (status) status.textContent = "Auto Adjust • " + (done.length ? done.join(", ") : "nothing changed");
      const wbOut = document.getElementById("wbReadout");
      if (wbOut && on.has(0)) wbOut.textContent = `Auto WB • Warmth ${fmt(val("warmDial"))} K, Tint ${fmt(val("tintDial"))}`;
    }
    document.getElementById("autoAdjustBtn")?.addEventListener("click", runAutoAdjust);
    document.getElementById("autoWbBtn")?.addEventListener("click", () => {
      const px = samplePixels();
      const wb = px && autoWB(px);
      const out = document.getElementById("wbReadout");
      if (!wb) { if (out) out.textContent = "Auto WB needs a normally exposed photo with some neutral areas. Use Pick Gray instead."; return; }
      setVal("warmDial", wb.warmth); setVal("tintDial", wb.tint);
      paintAdjustReadouts();
      document.getElementById("warmDial")?.dispatchEvent(new Event("input"));
      if (out) out.textContent = `Auto WB • Warmth ${fmt(wb.warmth)} K, Tint ${fmt(wb.tint)}`;
    });
    document.getElementById("pickGrayBtn")?.addEventListener("click", () => {
      setVal("warmDial", 0); setVal("tintDial", 0);
      paintAdjustReadouts();
      document.getElementById("warmDial")?.dispatchEvent(new Event("input"));
      const out = document.getElementById("wbReadout");
      if (out) out.textContent = "Pick Gray • Warmth +0 K, Tint +0";
    });

    let pair = false;
    function flashMode() {
      const gel = document.getElementById("gelPick")?.value || "";
      const only = document.getElementById("onlyFlash")?.checked;
      const active = ["flashExposure","flashTemperature","flashTint","ambExposure","ambTemperature","ambTint"].some((id) => val(id) !== 0) || gel || document.getElementById("sourcePick")?.value || pair;
      const mode = document.getElementById("flashMode");
      const explain = document.getElementById("flashExplain");
      if (!active) {
        if (mode) { mode.textContent = "Not in use"; mode.style.color = ""; }
        if (explain) explain.textContent = "Balance the flash and the ambient light separately. For an exact result, use a frame shot from the same spot with the flash off.";
        return;
      }
      const name = pair ? "Measured" : only && gel && gel !== "bare" ? "Declared gel" : "Assisted";
      if (mode) { mode.textContent = "Mode: " + name; mode.style.color = name === "Assisted" ? "#ff9f0a" : "#30d158"; }
      if (explain) explain.textContent = name === "Measured"
        ? "The flash was separated with your flash-off frame. Exact arithmetic on the RAW data."
        : name === "Declared gel"
        ? "You named the gel. Its maker's published value is undone through your camera's own color profile. A gray card would also catch a faded gel or a flash that is not the color its maker states."
        : "No flash-off frame, so where the flash landed is an estimate. Check it by eye.";
    }
    function paintFlash() {
      setOut("flashExposureVal", fmt(val("flashExposure"), 2));
      setOut("flashTemperatureVal", fmt(val("flashTemperature")));
      setOut("flashTintVal", fmt(val("flashTint")));
      setOut("ambExposureVal", fmt(val("ambExposure"), 2));
      setOut("ambTemperatureVal", fmt(val("ambTemperature")));
      setOut("ambTintVal", fmt(val("ambTint")));
      setOut("skinMatchVal", String(Math.round(val("skinMatchDial", 100))));
      setOut("flashMeter", fmt(-val("flashExposure"), 2));
      setOut("ambMeter", fmt(-val("ambExposure"), 2));
      flashMode();
      if (!graded) return;
      const gel = document.getElementById("gelPick");
      const opt = gel?.selectedOptions?.[0];
      const mired = Number(opt?.dataset?.mired || 0);
      const cc = Number(opt?.dataset?.cc || 0);
      const src = Number(document.getElementById("sourcePick")?.value || 5500);
      const flashEv = val("flashExposure");
      const ambEv = val("ambExposure");
      const temp = val("flashTemperature") + val("ambTemperature") + mired * 8 + (src - 5500) * 0.15;
      const tint = val("flashTint") + val("ambTint") + cc * 0.6;
      const skin = val("skinMatchDial", 100) / 100;
      const bright = Math.pow(2, flashEv * 0.55 + ambEv * 0.35);
      const base = graded.style.filter || "";
      const cleaned = base.replace(/\s*brightness\([^)]*\)/g, "").replace(/\s*sepia\([^)]*\)/g, "").replace(/\s*hue-rotate\([^)]*\)/g, "");
      graded.style.filter = cleaned + ` brightness(${bright.toFixed(3)}) sepia(${Math.max(0, temp / 900).toFixed(3)}) hue-rotate(${(-temp / 40 + tint * 0.4).toFixed(1)}deg) saturate(${(1 + Math.abs(cc) / 180 + (1 - skin) * 0.05).toFixed(3)})`;
    }
    ["flashExposure","flashTemperature","flashTint","ambExposure","ambTemperature","ambTint","skinMatchDial"].forEach((id) => {
      document.getElementById(id)?.addEventListener("input", () => { if (typeof syncGrade === "function") syncGrade(); paintFlash(); });
    });
    ["gelPick","sourcePick","onlyFlash"].forEach((id) => document.getElementById(id)?.addEventListener("change", () => { if (typeof syncGrade === "function") syncGrade(); paintFlash(); }));
    const note = (id, text) => { const el = document.getElementById(id); if (el) el.textContent = text; };
    document.getElementById("readLightBtn")?.addEventListener("click", () => {
      note("meterLine", `Flash ${fmt(-val("flashExposure"), 2)} stops · Ambient ${fmt(-val("ambExposure"), 2)} stops`);
    });
    document.getElementById("meterSpotBtn")?.addEventListener("click", () => note("meterLine", "Click the spot to meter. Without a spot the subject is metered."));
    document.getElementById("grayCardBtn")?.addEventListener("click", () => note("meterLine", "Click an 18 % gray card in the photo: the exact light on it."));
    document.getElementById("lightDirBtn")?.addEventListener("click", () => note("aimLine", "Main light from camera left, slightly above."));
    document.getElementById("markEyeBtn")?.addEventListener("click", () => note("aimLine", "Zoom in on one eye, then click the left edge of the iris, its right edge, and the light's reflection."));
    document.getElementById("flashGrayBtn")?.addEventListener("click", () => note("flashWarn", "Click something gray in the photo. With a flash-off frame, one click balances both lights."));
    document.getElementById("findPairBtn")?.addEventListener("click", () => { pair = true; note("pairName", "Flash-off frame"); paintFlash(); });
    document.getElementById("choosePairBtn")?.addEventListener("click", () => { pair = true; note("pairName", "Chosen flash-off frame"); paintFlash(); });
    document.getElementById("dropPairBtn")?.addEventListener("click", () => { pair = false; note("pairName", ""); paintFlash(); });
    document.getElementById("addLightBtn")?.addEventListener("click", () => note("pairName", "Extra light frame"));
    document.getElementById("matchSkinBtn")?.addEventListener("click", () => note("flashWarn", "Choose a photo of the same person with good skin color."));
    document.getElementById("shineBtn")?.addEventListener("click", () => note("flashWarn", pair ? "Flash color read from shine on skin." : "Shine on skin has the flash's own color. Needs a flash-off frame."));

    const presets = {
      Natural: { heal: 100, toneEven: 25, texture: 50, mattify: 25, toneEvening: 15, rednessCalm: 20 },
      Corporate: { heal: 100, toneEven: 35, texture: 50, mattify: 45, toneEvening: 25, rednessCalm: 30 },
      "Wedding Soft": { heal: 100, toneEven: 50, texture: 45, mattify: 35, toneEvening: 30, rednessCalm: 35 },
      Fashion: { heal: 100, toneEven: 45, texture: 55, mattify: 50, toneEvening: 30, rednessCalm: 30 },
    };
    function syncSkin() {
      const master = val("masterDial", 100) / 100;
      const tone = val("rt-toneEven", 35) / 70;
      const texture = val("rt-texture", 50);
      const mattify = val("rt-mattify", 30) / 80;
      const redness = val("rt-rednessCalm", 25) / 70;
      document.querySelectorAll("[data-retouch]").forEach((el) => setOut(el.id + "Val", String(Math.round(Number(el.value)))));
      setOut("masterVal", Math.round(master * 100) + " %");
      const after = document.getElementById("retouchAfter");
      if (!after) return;
      const smooth = Math.max(0, (50 - texture) / 50) * master * 0.6 + tone * master * 0.35;
      const bright = 1 + mattify * master * 0.04;
      const sat = 1 - redness * master * 0.08;
      after.style.filter = `brightness(${bright.toFixed(3)}) contrast(${(1 - tone * master * 0.06).toFixed(3)}) saturate(${sat.toFixed(3)}) blur(${(smooth * 0.7).toFixed(2)}px)`;
    }
    document.querySelectorAll("[data-retouch], #masterDial").forEach((el) => el.addEventListener("input", syncSkin));
    document.getElementById("retouchPreset")?.addEventListener("change", (e) => {
      const p = presets[e.target.value];
      if (!p) return;
      Object.entries(p).forEach(([k, v]) => setVal("rt-" + k, v));
      syncSkin();
      note("retouchStatus", "Preset " + e.target.value + " applied (Safe-Batch features only).");
    });
    document.querySelectorAll("[data-retouch-mode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll("[data-retouch-mode]").forEach((b) => b.classList.toggle("is-active", b === btn));
        note("retouchStatus", btn.dataset.retouchMode === "auto" ? "Safe-Batch Auto enabled on this photo." : "Manual mode enabled — Safe-Batch defaults off on this photo.");
      });
    });
    const before = document.getElementById("retouchBefore");
    const hold = document.getElementById("holdBeforeBtn");
    hold?.addEventListener("pointerdown", () => { const a = document.getElementById("retouchAfter"); if (a) a.style.opacity = "0"; });
    hold?.addEventListener("pointerup", () => { const a = document.getElementById("retouchAfter"); if (a) a.style.opacity = ""; });
    hold?.addEventListener("pointerleave", () => { const a = document.getElementById("retouchAfter"); if (a) a.style.opacity = ""; });
    document.getElementById("retouchFrameBtn")?.addEventListener("click", () => note("retouchStatus", "Retouch This Frame · working copy only"));

    paintAdjustReadouts();
    paintFlash();
    syncSkin();
  })();


// Real macOS Interface Showcase Switcher
(() => {
  const shot = document.getElementById("realAppShot");
  const callouts = document.getElementById("realAppCallouts");
  const triggers = document.querySelectorAll("[data-real-ws]");
  if (!shot || !callouts || !triggers.length) return;

  const WORKSPACES = {
    retouch: {
      src: "./assets/app-retouch.webp?v=samples2",
      alt: "Real I AM RAW macOS Retouch workspace showing the clean royalty-free portrait beside the native portrait retouch sliders",
      items: [
        { k: "34 NATIVE SLIDERS", p: "Skin, Dodge &amp; Burn, Eyes, Mouth, and Hair grouped with real-time <code>Safe-Batch</code>, <code>Review</code>, and <code>Per-Image</code> guardrails." },
        { k: "PROTECTED MARKS QUEUE", p: "Moles, scars, and uncertain marks stay protected automatically until you explicitly click <code>Unprotect</code> in the right Review Queue." },
        { k: "16-BIT NON-DESTRUCTIVE", p: "Master strength slider, instant <code>Split</code> / <code>Side by side</code> compare, snapshots, and 4-at-a-time Safe-Batch portrait queue." }
      ]
    },
    aiedit: {
      src: "./assets/app-aiedit.webp?v=rfmore1",
      alt: "Real I AM RAW macOS AI Edit workspace showing the royalty-free studio fashion portrait with the Studio Agent panel",
      items: [
        { k: "STUDIO AGENT · 44 TOOLS", p: "Type or speak plain-language edits powered by your own <code>Codex · ChatGPT</code> or Claude subscription — zero middleware markup." },
        { k: "51-PANEL DOCK & HISTOGRAM", p: "Live RGB clipping readout, Zoom, Snapshots, <code>Split</code> / <code>Side by side</code> compare, and the full 9-group studio tool dock." },
        { k: "ON-DEVICE VISION MASKING", p: "Apple Vision detects subject and background locally on your Mac with adjustable Strength and Feather controls." }
      ]
    },
    cull: {
      src: "./assets/app-cull.webp?v=rfmore1",
      alt: "Real I AM RAW macOS AI Burst Cull workspace showing side-by-side burst frame comparison with Apple Vision Keeper and Alternate confidence badges",
      items: [
        { k: "APPLE VISION BURST CULL", p: "Automatically groups rapid bursts and scores sharpness, duplicates, and exposure locally with zero cloud upload." },
        { k: "KEEPER & CONFIDENCE BADGES", p: "Every frame shows clear <code>KEEPER</code>, <code>ALT</code>, <code>REVIEW</code>, or <code>REJECT</code> reasoning and confidence percentage." },
        { k: "KEYBOARD-FIRST SPEED", p: "Press <code>c</code> to confirm a burst group, flip frames in <code>0.57ms</code>, or ask for an optional AI second opinion." }
      ]
    },
    library: {
      src: "./assets/app-library.webp?v=rejected-scenes1",
      alt: "Real I AM RAW macOS Library workspace showing Projects, Session folders, Favorites, Smart albums, and contact sheet grid with keeper badges and star ratings; out-of-focus scenes of an autumn forest, an empty cobblestone alley, a mountain lake, and a coastal lighthouse are marked as rejected",
      items: [
        { k: "120.9ms COLD FOLDER OPEN", p: "Open a 520-RAW shoot directly from disk or card without waiting for slow catalog imports." },
        { k: "PROJECTS & SMART ALBUMS", p: "Organize shoots with Session folders, pinned Favorites, Smart albums, and one-click Album from selection." },
        { k: "0-BYTE RAW MUTATION", p: "Original camera RAW files stay bit-identical (SHA-256 verified); ratings and edits write to clean XMP sidecars." }
      ]
    },
    export: {
      src: "./assets/app-export.webp?v=rfmore1",
      alt: "Real I AM RAW macOS Export tools showing the royalty-free fashion portrait with Output Tools, JPEG sRGB export recipes, and Contact Sheet Print controls",
      items: [
        { k: "ONE-CLICK EXPORT RECIPES", p: "Deliver Web sRGB, Display P3, 16-bit TIFF, or 300 DPI Print Adobe RGB with repeatable naming and watermarks." },
        { k: "LOCAL AUTOSAVE & BATCH", p: "Process full selections with non-blocking background export while you keep culling or retouching." },
        { k: "CONTACT SHEET & ⌘P PRINT", p: "Generate offline client HTML proofing galleries or print directly through native macOS color management." }
      ]
    }
  };

  const retouchCompare = document.getElementById("retouchCompare");
  const retouchSamples = document.getElementById("retouchSamples");
  const retouchBeforeShot = document.getElementById("retouchCompareBefore");
  const retouchRange = document.getElementById("retouchCompareRange");
  const retouchLine = document.getElementById("retouchCompareLine");
  const RETOUCH_SAMPLES = {
    beauty: {
      after: "./assets/app-retouch.webp?v=samples2",
      before: "./assets/app-retouch-before.webp?v=samples2",
      alt: "Real I AM RAW macOS Retouch workspace showing the white-background beauty portrait beside the native portrait retouch sliders"
    },
    suit: {
      after: "./assets/app-retouch-suit.webp?v=samples2",
      before: "./assets/app-retouch-suit-before.webp?v=samples2",
      alt: "Real I AM RAW macOS Retouch workspace showing the royalty-free dark suit portrait beside the native portrait retouch sliders"
    },
    studio: {
      after: "./assets/app-retouch-studio.webp?v=samples2",
      before: "./assets/app-retouch-studio-before.webp?v=samples2",
      alt: "Real I AM RAW macOS Retouch workspace showing the royalty-free studio beauty portrait beside the native portrait retouch sliders"
    },
    cream: {
      after: "./assets/app-retouch-cream.webp?v=samples2",
      before: "./assets/app-retouch-cream-before.webp?v=samples2",
      alt: "Real I AM RAW macOS Retouch workspace showing the royalty-free cream blazer editorial portrait beside the native portrait retouch sliders"
    },
    wedding: {
      after: "./assets/app-retouch-wedding.webp?v=samples2",
      before: "./assets/app-retouch-wedding-before.webp?v=samples2",
      alt: "Real I AM RAW macOS Retouch workspace showing the royalty-free golden-hour wedding portrait beside the native portrait retouch sliders"
    },
    interior: {
      after: "./assets/app-retouch-interior.webp?v=samples2",
      before: "./assets/app-retouch-interior-before.webp?v=samples2",
      alt: "Real I AM RAW macOS Retouch workspace showing a royalty-free indoor kitchen and living interior beside the native retouch sliders"
    }
  };
  let retouchSample = "beauty";
  let activeWorkspace = "retouch";

  function setRetouchSplit(value) {
    const pct = Math.max(0, Math.min(100, Number(value)));
    if (!retouchCompare) return;
    retouchCompare.style.setProperty("--split", String(pct / 100));
  }

  function syncRetouchChrome() {
    const on = activeWorkspace === "retouch";
    if (retouchCompare) retouchCompare.hidden = !on;
    if (retouchSamples) retouchSamples.hidden = !on;
  }

  function applyRetouchSample(key) {
    const sample = RETOUCH_SAMPLES[key];
    if (!sample) return;
    retouchSample = key;
    WORKSPACES.retouch.src = sample.after;
    WORKSPACES.retouch.alt = sample.alt;
    if (retouchBeforeShot) retouchBeforeShot.src = sample.before;
    document.querySelectorAll("[data-retouch-sample]").forEach((btn) => {
      const active = btn.getAttribute("data-retouch-sample") === key;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", String(active));
    });
    if (activeWorkspace === "retouch") {
      shot.src = sample.after;
      shot.alt = sample.alt;
    }
  }

  function selectWorkspace(key) {
    const ws = WORKSPACES[key];
    if (!ws) return;
    activeWorkspace = key;
    syncRetouchChrome();
    shot.src = ws.src;
    shot.alt = ws.alt;
    callouts.innerHTML = ws.items.map(item =>
      '<div class="real-callout"><span class="real-callout-k">' + item.k + '</span><p>' + item.p + '</p></div>'
    ).join("");
    triggers.forEach(btn => {
      const active = btn.getAttribute("data-real-ws") === key;
      btn.classList.toggle("is-active", active);
      if (btn.getAttribute("role") === "tab") {
        btn.setAttribute("aria-selected", String(active));
      }
    });
  }

  triggers.forEach(btn => {
    btn.addEventListener("click", () => selectWorkspace(btn.getAttribute("data-real-ws")));
  });

  document.querySelectorAll("[data-retouch-sample]").forEach((btn) => {
    btn.addEventListener("click", () => applyRetouchSample(btn.getAttribute("data-retouch-sample")));
  });
  retouchRange?.addEventListener("input", () => setRetouchSplit(retouchRange.value));
  setRetouchSplit(50);
  syncRetouchChrome();

  const BA_PAIRS = [
    { name: "Studio portrait", before: "./assets/rf/studio-portrait-before.webp", after: "./assets/studio-portrait.webp" },
    { name: "Beauty skin", before: "./assets/rf/beauty-closeup-before.webp", after: "./assets/beauty-closeup.webp" },
    { name: "Wedding", before: "./assets/rf/wedding-golden-before.webp", after: "./assets/wedding-golden.webp" },
    { name: "Dark suit", before: "./assets/rf/dark-suit-before.webp", after: "./assets/rf/dark-suit.webp" },
    { name: "Outdoor editorial", before: "./assets/rf/swimwear-editorial-before.webp", after: "./assets/swimwear-editorial.webp" },
    { name: "Bridal gown", before: "./assets/rf/bridal-gown-before.webp", after: "./assets/rf/bridal-gown.webp" },
    { name: "Natural light", before: "./assets/rf/natural-light-before.webp", after: "./assets/rf/natural-light.webp" },
    { name: "Gold editorial", before: "./assets/rf/gold-fashion-before.webp", after: "./assets/rf/gold-fashion.webp" },
    { name: "Tall grass", before: "./assets/rf/tall-grass-before.webp", after: "./assets/rf/tall-grass.webp" },
    { name: "Winter portrait", before: "./assets/rf/winter-portrait-before.webp", after: "./assets/rf/winter-portrait.webp" },
    { name: "Studio beauty", before: "./assets/rf/studio-beauty-before.webp", after: "./assets/rf/studio-beauty.webp" },
    { name: "Cream blazer", before: "./assets/rf/cream-blazer-before.webp", after: "./assets/rf/cream-blazer.webp" },
    { name: "Interior kitchen", before: "./assets/rf/interior-kitchen-before.webp", after: "./assets/rf/interior-kitchen.webp" },
    { name: "Interior living room", before: "./assets/rf/interior-living-before.webp", after: "./assets/rf/interior-living.webp" },
    { name: "Interior dining", before: "./assets/rf/interior-dining-before.webp", after: "./assets/rf/interior-dining.webp" },
  ];
  let activePair = 0;
  function showBeforeAfterPair(index) {
    const pair = BA_PAIRS[index];
    if (!pair) return;
    activePair = index;
    // This block runs in its own scope; switch back to Adjust through its tab.
    const adjustTab = document.getElementById("tab-adjust");
    if (adjustTab && !adjustTab.classList.contains("is-active")) adjustTab.click();
    const raw = document.querySelector(".loupe-raw");
    const graded = document.getElementById("loupeGraded");
    if (raw) raw.src = pair.before;
    if (graded) graded.src = pair.after;
    renderBeforeAfterPairs();
  }
  function renderBeforeAfterPairs() {
    const bar = document.getElementById("baPairs");
    if (!bar) return;
    bar.querySelectorAll(".ba-pair").forEach((n) => n.remove());
    BA_PAIRS.forEach((pair, i) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "ba-pair" + (i === activePair ? " is-active" : "");
      b.setAttribute("aria-label", pair.name + " before and after");
      b.innerHTML = '<img src="' + pair.after + '" alt="" /><span>' + pair.name + "</span>";
      b.addEventListener("click", () => showBeforeAfterPair(i));
      bar.appendChild(b);
    });
  }
  renderBeforeAfterPairs();

})();
