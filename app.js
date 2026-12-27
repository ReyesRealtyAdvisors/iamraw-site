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
