# I AM RAW 1.4.1 — Commercial Launch Site (`launch-site/`)

Static, zero-dependency black/gold/white commercial landing page for **I AM RAW 1.4.1** (by **IAMIMAGERY**), ready for instant deployment on Vercel.

## Quick Local Preview

```bash
python3 -m http.server 8080 --directory launch-site
# Open http://localhost:8080
```

## Deploy to Vercel

1. Upload your signed & notarized `dist/IAMRaw-1.4.1.dmg` to your download host (Vercel Blob, Cloudflare R2, or GitHub Releases).
2. Update `launch-site/config.js` with:
   - `downloadUrl`: public HTTPS URL to `IAMRaw-1.4.1.dmg`
   - `checkout.license`: Stripe Payment Link / LemonSqueezy checkout URL for the $299 license
   - `checkout.creditsStarter` / `creditsStudio` / `creditsAgency`: Stripe Payment Links for $10 / $25 / $75 credit packs
3. Deploy:

```bash
cd launch-site
vercel --prod
```
