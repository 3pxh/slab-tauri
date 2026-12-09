// Replace the App Store screenshots with the PNGs in screenshots/<device>/.
//
//   npm run screenshots:upload               # upload to the editable version
//   npm run screenshots:upload -- --dry-run  # show what would change
//
// Uses the App Store Connect API (credentials: see scripts/asc.ts). Targets the
// app version that can still be edited (Prepare for Submission, Rejected, ...);
// if there is none, creates one named after package.json's version. Nothing is
// submitted for review. Every localization of that version gets the same
// screenshots, in filename order.

import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { asc, ascAll } from './asc.ts';

const ROOT = join(import.meta.dirname, '..');
const BUNDLE_ID = 'com.hoqqanen.slab';
const DIRS: Record<string, string> = {
  iphone: 'APP_IPHONE_65',          // 1242x2688
  ipad: 'APP_IPAD_PRO_3GEN_129',    // 2064x2752
};
const EDITABLE = ['PREPARE_FOR_SUBMISSION', 'DEVELOPER_REJECTED', 'REJECTED', 'METADATA_REJECTED', 'INVALID_BINARY'];

const dryRun = process.argv.includes('--dry-run');
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

async function editableVersion(appId: string) {
  const versions = await ascAll(`/apps/${appId}/appStoreVersions?filter[platform]=IOS&limit=20`);
  const editable = versions.find(v => EDITABLE.includes(v.attributes.appStoreState));
  if (editable) return editable;

  const versionString = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version;
  console.log(`No editable version; creating ${versionString} (draft, not submitted)`);
  if (dryRun) return null;
  const res = await asc('POST', '/appStoreVersions', {
    data: {
      type: 'appStoreVersions',
      attributes: { platform: 'IOS', versionString },
      relationships: { app: { data: { type: 'apps', id: appId } } },
    },
  });
  return res.data;
}

async function screenshotSet(localizationId: string, displayType: string) {
  const sets = await ascAll(`/appStoreVersionLocalizations/${localizationId}/appScreenshotSets`);
  const found = sets.find(s => s.attributes.screenshotDisplayType === displayType);
  if (found || dryRun) return found;
  const res = await asc('POST', '/appScreenshotSets', {
    data: {
      type: 'appScreenshotSets',
      attributes: { screenshotDisplayType: displayType },
      relationships: { appStoreVersionLocalization: { data: { type: 'appStoreVersionLocalizations', id: localizationId } } },
    },
  });
  return res.data;
}

async function uploadOne(setId: string, file: string, fileName: string) {
  const bytes = readFileSync(file);
  const { data: shot } = await asc('POST', '/appScreenshots', {
    data: {
      type: 'appScreenshots',
      attributes: { fileName, fileSize: bytes.length },
      relationships: { appScreenshotSet: { data: { type: 'appScreenshotSets', id: setId } } },
    },
  });
  for (const op of shot.attributes.uploadOperations) {
    const headers = Object.fromEntries(op.requestHeaders.map((h: any) => [h.name, h.value]));
    const res = await fetch(op.url, { method: op.method, headers, body: bytes.subarray(op.offset, op.offset + op.length) });
    if (!res.ok) throw new Error(`Uploading ${fileName} failed: ${res.status} ${await res.text()}`);
  }
  await asc('PATCH', `/appScreenshots/${shot.id}`, {
    data: {
      type: 'appScreenshots', id: shot.id,
      attributes: { uploaded: true, sourceFileChecksum: createHash('md5').update(bytes).digest('hex') },
    },
  });
  return shot.id as string;
}

async function waitProcessed(ids: string[]) {
  const pending = new Set(ids);
  for (let tries = 0; pending.size && tries < 60; tries++) {
    for (const id of [...pending]) {
      const { data } = await asc('GET', `/appScreenshots/${id}`);
      const state = data.attributes.assetDeliveryState?.state;
      if (state === 'COMPLETE') pending.delete(id);
      else if (state === 'FAILED') {
        throw new Error(`${data.attributes.fileName} failed processing: ${JSON.stringify(data.attributes.assetDeliveryState.errors)}`);
      }
    }
    if (pending.size) await sleep(2000);
  }
  if (pending.size) console.warn(`${pending.size} screenshot(s) still processing; check App Store Connect.`);
}

async function main() {
  const { data: apps } = await asc('GET', `/apps?filter[bundleId]=${BUNDLE_ID}`);
  if (!apps.length) throw new Error(`No app with bundle id ${BUNDLE_ID}`);
  const app = apps[0];

  const version = await editableVersion(app.id);
  if (!version) return; // dry run with no editable version
  console.log(`${app.attributes.name} ${version.attributes.versionString} (${version.attributes.appStoreState})${dryRun ? ' [dry run]' : ''}`);

  const localizations = await ascAll(`/appStoreVersions/${version.id}/appStoreVersionLocalizations`);
  for (const loc of localizations) {
    for (const [dir, displayType] of Object.entries(DIRS)) {
      const folder = join(ROOT, 'screenshots', dir);
      if (!existsSync(folder)) continue;
      const files = readdirSync(folder).filter(f => f.endsWith('.png')).sort();
      if (!files.length) continue;

      const set = await screenshotSet(loc.id, displayType);
      const old = set ? await ascAll(`/appScreenshotSets/${set.id}/appScreenshots`) : [];
      console.log(`${loc.attributes.locale} ${displayType}: replace ${old.length} with ${files.join(', ')}`);
      if (dryRun) continue;

      for (const s of old) await asc('DELETE', `/appScreenshots/${s.id}`);
      const ids: string[] = [];
      for (const f of files) ids.push(await uploadOne(set.id, join(folder, f), f));
      await waitProcessed(ids);
    }
  }
  console.log(dryRun ? 'Dry run: nothing changed.' : 'Done. Review in App Store Connect before submitting.');
}

main().catch(err => { console.error(err.message ?? err); process.exit(1); });
