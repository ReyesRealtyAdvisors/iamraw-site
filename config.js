// I AM RAW 1.4.1 — Commercial Launch Configuration
// Update these URLs once your signed/notarized DMG is uploaded and Stripe checkout links are live.
window.IMRAW_CONFIG = {
  version: "1.4.1",
  build: "154",
  releaseDate: "2026-12-27",
  brand: "IAMIMAGERY",
  dmgFilename: "IAMRaw-1.4.1.dmg",
  // Replace with your CDN / R2 / GitHub Release / Vercel Blob URL for the notarized DMG:
  downloadUrl: "https://github.com/ReyesRealtyAdvisors/iamraw-site/releases/latest/download/IAMRaw-1.4.1.dmg",
  // Replace with live Stripe Payment Links or LemonSqueezy checkout URLs:
  checkout: {
    license: "https://buy.stripe.com/9B600k0jB5IY0JZ1gpfEk00",        // e.g. "https://buy.stripe.com/..."
    creditsStarter: "https://buy.stripe.com/6oU4gA9Ubfjy1O3gbjfEk02", // $10 -> $10.00 credits
    creditsStudio: "https://buy.stripe.com/8x2aEYearc7m0JZ1gpfEk01",  // $25 -> $27.50 credits (+10% bonus)
    creditsAgency: "https://buy.stripe.com/dRm6oIgizc7m1O39MVfEk03",  // $75 -> $85.00 credits (+13% bonus)
  },
  creditsApiBase: "https://raw.iamimagery.com",
  supportEmail: "studio@iamimagery.com",
};
