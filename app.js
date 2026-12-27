(() => {
  const cfg = window.IMRAW_CONFIG || {
    version: "1.4.1",
    dmgFilename: "IAMRaw-1.4.1.dmg",
    downloadUrl: "https://github.com/ReyesRealtyAdvisors/iamraw-site/releases/latest/download/IAMRaw-1.4.1.dmg",
    checkout: {},
    supportEmail: "studio@iamimagery.com",
  };

  // Mobile navigation drawer
  const navToggle = document.getElementById("navToggle");
  const mobileNav = document.getElementById("mobileNav");
  if (navToggle && mobileNav) {
    navToggle.addEventListener("click", () => {
      const open = navToggle.getAttribute("aria-expanded") === "true";
      navToggle.setAttribute("aria-expanded", String(!open));
      mobileNav.hidden = open;
    });
    mobileNav.querySelectorAll("a, button").forEach((el) => {
      el.addEventListener("click", () => {
        navToggle.setAttribute("aria-expanded", "false");
        mobileNav.hidden = true;
      });
    });
  }

  // Interactive Studio Frame Tabs
  const tabs = document.querySelectorAll(".studio-tab");
  const panels = document.querySelectorAll(".studio-stage");
  tabs.forEach((tab) => {
    tab.addEventListener("click", () => {
      const target = tab.dataset.tab;
      tabs.forEach((t) => {
        const active = t === tab;
        t.classList.toggle("is-active", active);
        t.setAttribute("aria-selected", String(active));
      });
      panels.forEach((panel) => {
        panel.hidden = panel.dataset.panel !== target;
      });
    });
  });

  // Before / After Retouch Slider
  const slider = document.getElementById("compareSlider");
  const afterLayer = document.getElementById("compareAfter");
  const divider = document.getElementById("compareDivider");
  if (slider && afterLayer && divider) {
    const syncCompare = () => {
      const pct = Number(slider.value);
      afterLayer.style.clipPath = `inset(0 0 0 ${pct}%)`;
      divider.style.left = `${pct}%`;
    };
    slider.addEventListener("input", syncCompare);
    syncCompare();
  }

  // Modal helpers for DMG Download & Stripe/LemonSqueezy Checkout hooks
  const modal = document.getElementById("actionModal");
  const modalEyebrow = document.getElementById("modalEyebrow");
  const modalTitle = document.getElementById("modalTitle");
  const modalBody = document.getElementById("modalBody");
  const modalDetails = document.getElementById("modalDetails");
  const modalPrimary = document.getElementById("modalPrimary");
  const modalClose = document.getElementById("modalClose");
  const modalDismiss = document.getElementById("modalDismiss");

  const closeModal = () => {
    if (modal && modal.open) modal.close();
  };
  modalClose?.addEventListener("click", closeModal);
  modalDismiss?.addEventListener("click", closeModal);
  modal?.addEventListener("click", (e) => {
    if (e.target === modal) closeModal();
  });

  function openModal({ eyebrow, title, body, details, primaryLabel, primaryHref, downloadName }) {
    if (!modal) return;
    modalEyebrow.textContent = eyebrow;
    modalTitle.textContent = title;
    modalBody.textContent = body;
    modalDetails.innerHTML = details;
    modalPrimary.textContent = primaryLabel;
    modalPrimary.href = primaryHref;
    if (downloadName) {
      modalPrimary.setAttribute("download", downloadName);
    } else {
      modalPrimary.removeAttribute("download");
    }
    modal.showModal();
  }

  const PACK_META = {
    starter: { label: "Starter Pack ($10 → $10.00 Credits)", key: "creditsStarter" },
    studio: { label: "Studio Pack ($25 → $27.50 Credits · +10% Bonus)", key: "creditsStudio" },
    agency: { label: "Agency Pack ($75 → $85.00 Credits · +13% Bonus)", key: "creditsAgency" },
  };

  document.querySelectorAll("[data-action]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const action = btn.dataset.action;

      if (action === "download-dmg") {
        openModal({
          eyebrow: `I AM RAW ${cfg.version} · MACOS DMG`,
          title: `Download ${cfg.dmgFilename}`,
          body: "Drag I AM RAW.app into Applications and open any RAW shoot folder. Every local tool is unlocked free for 14 days — no credit card or account required.",
          details: [
            `Package: ${cfg.dmgFilename}`,
            "Requirements: macOS 14 Sonoma or newer",
            "Signing: Developer ID Application (QP9N29YWRL)",
            "Includes: Bundled LibRaw 0.22.3 (1,258 cameras)",
          ].join("<br>"),
          primaryLabel: `Download ${cfg.dmgFilename}`,
          primaryHref: cfg.downloadUrl,
          downloadName: cfg.dmgFilename,
        });
        return;
      }

      if (action === "checkout-license") {
        const url = cfg.checkout?.license;
        if (url) {
          window.open(url, "_blank", "noopener,noreferrer");
          return;
        }
        openModal({
          eyebrow: "COMMERCIAL LICENSE · $299 ONE-TIME",
          title: "I AM RAW 1.4.1 Pro Checkout",
          body: "Your Stripe checkout link plugs directly into launch-site/config.js (checkout.license). Once connected, completed orders automatically issue a license key via credits-proxy.",
          details: [
            "Webhook: POST /api/v1/webhooks/stripe",
            "Metadata: product_type=license",
            "Activations: 3 Macs per license",
            `Support: ${cfg.supportEmail}`,
          ].join("<br>"),
          primaryLabel: "Contact Studio Sales",
          primaryHref: `mailto:${cfg.supportEmail}?subject=I%20AM%20RAW%201.4.1%20License`,
        });
        return;
      }

      if (action === "checkout-credits") {
        const packId = btn.dataset.pack || "studio";
        const meta = PACK_META[packId] || PACK_META.studio;
        const url = cfg.checkout?.[meta.key];
        if (url) {
          window.open(url, "_blank", "noopener,noreferrer");
          return;
        }
        openModal({
          eyebrow: "I AM RAW CREDITS · TOP-UP",
          title: meta.label,
          body: "Connect your Stripe Payment Link in launch-site/config.js to enable instant 1-click credit top-ups. Completed payments atomically credit the photographer's license wallet.",
          details: [
            `Config key: checkout.${meta.key}`,
            `Webhook metadata: product_type=credits_topup, pack=${packId}`,
            `Credits API: ${cfg.creditsApiBase}/api/v1/ai/edit`,
          ].join("<br>"),
          primaryLabel: "Request Credits Top-Up",
          primaryHref: `mailto:${cfg.supportEmail}?subject=I%20AM%20RAW%20Credits%20(${encodeURIComponent(packId)})`,
        });
      }
    });
  });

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
      { threshold: 0.12, rootMargin: "0px 0px -30px 0px" }
    );
    reveals.forEach((el) => observer.observe(el));
  } else {
    reveals.forEach((el) => el.classList.add("is-visible"));
  }
})();
