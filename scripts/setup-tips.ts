// Creates (or completes) the tip jar's consumable in-app purchases in App Store
// Connect: product, en-US name/description, price, availability in every
// territory, and the App Review screenshot. Safe to run again: existing pieces
// are left alone. Never submits anything.
//
//   npx tsx scripts/setup-tips.ts [--dry-run]
//
// Review screenshot: screenshots/tip-review.png (the Support sheet).
// Product ids must match src/lib/tipJar.ts.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { asc, ascAll } from './asc';

const ROOT = join(import.meta.dirname, '..');
const BUNDLE_ID = 'com.hoqqanen.slab';
const SCREENSHOT = join(ROOT, 'screenshots/tip-review.png');
const REVIEW_NOTE = 'An optional tip to support the developer. It unlocks nothing. Open the app, then tap "Support Slab" on the home screen.';

const TIPS = [
  { productId: 'com.hoqqanen.slab.tip.small', reference: 'Tip - Small', name: 'Small Thanks', description: 'A small tip to support Slab.', price: 1 },
  { productId: 'com.hoqqanen.slab.tip.medium', reference: 'Tip - Medium', name: 'Big Thanks', description: 'A bigger tip to help make more games.', price: 3 },
  { productId: 'com.hoqqanen.slab.tip.large', reference: 'Tip - Large', name: 'Huge Thanks', description: 'A generous tip to help make more games.', price: 5 },
];

// asc() paths are relative to /v1; in-app purchase reads and creation live under /v2.
const V2 = 'https://api.appstoreconnect.apple.com/v2';

const dryRun = process.argv.includes('--dry-run');
const log = (s: string) => console.log(s);

async function main() {
  const { data: [app] } = await asc('GET', `/apps?filter[bundleId]=${BUNDLE_ID}`);
  log(`${app.attributes.name} (${app.id})${dryRun ? ' [dry run]' : ''}`);
  const existing = await ascAll(`/apps/${app.id}/inAppPurchasesV2?limit=200`);
  if (!existsSync(SCREENSHOT)) throw new Error(`Missing review screenshot ${SCREENSHOT}`);

  for (const tip of TIPS) {
    let iap = existing.find((i: any) => i.attributes.productId === tip.productId);
    log(`\n${tip.productId}: ${iap ? `exists (${iap.attributes.state})` : 'will create'}`);
    if (dryRun) {
      if (iap) {
        const pts = await ascAll(`${V2}/inAppPurchases/${iap.id}/pricePoints?filter[territory]=USA&limit=200`);
        const pp = pts.find((p: any) => Number(p.attributes.customerPrice) === tip.price);
        log(`  US price point for $${tip.price}: ${pp ? 'found' : 'NOT FOUND'}`);
      }
      continue;
    }

    if (!iap) {
      ({ data: iap } = await asc('POST', `${V2}/inAppPurchases`, {
        data: {
          type: 'inAppPurchases',
          attributes: { name: tip.reference, productId: tip.productId, inAppPurchaseType: 'CONSUMABLE', reviewNote: REVIEW_NOTE, familySharable: false },
          relationships: { app: { data: { type: 'apps', id: app.id } } },
        },
      }));
      log('  created');
    }

    // Name and description shown to buyers.
    const locs = await ascAll(`${V2}/inAppPurchases/${iap.id}/inAppPurchaseLocalizations`);
    if (!locs.some((l: any) => l.attributes.locale === 'en-US')) {
      await asc('POST', '/inAppPurchaseLocalizations', {
        data: {
          type: 'inAppPurchaseLocalizations',
          attributes: { locale: 'en-US', name: tip.name, description: tip.description },
          relationships: { inAppPurchaseV2: { data: { type: 'inAppPurchases', id: iap.id } } },
        },
      });
      log(`  en-US: ${tip.name} - ${tip.description}`);
    }

    // Price, set in USD; Apple derives the other territories.
    const schedule = await asc('GET', `${V2}/inAppPurchases/${iap.id}/iapPriceSchedule`).catch(() => null);
    if (!schedule?.data) {
      const pts = await ascAll(`${V2}/inAppPurchases/${iap.id}/pricePoints?filter[territory]=USA&limit=200`);
      const pp = pts.find((p: any) => Number(p.attributes.customerPrice) === tip.price);
      if (!pp) throw new Error(`No US price point at $${tip.price}`);
      await asc('POST', '/inAppPurchasePriceSchedules', {
        data: {
          type: 'inAppPurchasePriceSchedules',
          relationships: {
            inAppPurchase: { data: { type: 'inAppPurchases', id: iap.id } },
            baseTerritory: { data: { type: 'territories', id: 'USA' } },
            manualPrices: { data: [{ type: 'inAppPurchasePrices', id: '${price}' }] },
          },
        },
        included: [{
          type: 'inAppPurchasePrices', id: '${price}',
          attributes: { startDate: null },
          relationships: { inAppPurchasePricePoint: { data: { type: 'inAppPurchasePricePoints', id: pp.id } } },
        }],
      });
      log(`  price: $${pp.attributes.customerPrice}`);
    }

    // Sold everywhere the app is.
    const avail = await asc('GET', `${V2}/inAppPurchases/${iap.id}/inAppPurchaseAvailability`).catch(() => null);
    if (!avail?.data) {
      const territories = await ascAll('/territories?limit=200');
      await asc('POST', '/inAppPurchaseAvailabilities', {
        data: {
          type: 'inAppPurchaseAvailabilities',
          attributes: { availableInNewTerritories: true },
          relationships: {
            inAppPurchase: { data: { type: 'inAppPurchases', id: iap.id } },
            availableTerritories: { data: territories.map((t: any) => ({ type: 'territories', id: t.id })) },
          },
        },
      });
      log(`  available in ${territories.length} territories`);
    }

    // Screenshot for App Review.
    const shot = await asc('GET', `${V2}/inAppPurchases/${iap.id}/appStoreReviewScreenshot`).catch(() => null);
    if (!shot?.data) {
      const bytes = readFileSync(SCREENSHOT);
      const { data: s } = await asc('POST', '/inAppPurchaseAppStoreReviewScreenshots', {
        data: {
          type: 'inAppPurchaseAppStoreReviewScreenshots',
          attributes: { fileName: 'tip-review.png', fileSize: bytes.length },
          relationships: { inAppPurchaseV2: { data: { type: 'inAppPurchases', id: iap.id } } },
        },
      });
      for (const op of s.attributes.uploadOperations) {
        const headers = Object.fromEntries(op.requestHeaders.map((h: any) => [h.name, h.value]));
        const res = await fetch(op.url, { method: op.method, headers, body: bytes.subarray(op.offset, op.offset + op.length) });
        if (!res.ok) throw new Error(`Screenshot upload failed: ${res.status} ${await res.text()}`);
      }
      await asc('PATCH', `/inAppPurchaseAppStoreReviewScreenshots/${s.id}`, {
        data: { type: 'inAppPurchaseAppStoreReviewScreenshots', id: s.id, attributes: { uploaded: true, sourceFileChecksum: createHash('md5').update(bytes).digest('hex') } },
      });
      log('  review screenshot uploaded');
    }

    const { data: now } = await asc('GET', `${V2}/inAppPurchases/${iap.id}`);
    log(`  state: ${now.attributes.state}`);
  }
}

main().catch(e => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
