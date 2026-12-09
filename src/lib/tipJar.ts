// Tip jar: optional App Store tips (consumable in-app purchases) that support
// Slab. iOS app only; the StoreKit side is src-tauri/plugins/tauri-plugin-tip-jar.
// Tips unlock nothing.
import { invoke } from '@tauri-apps/api/core';
import { isIOS } from '../utils';

/** Product ids in App Store Connect, smallest first. */
export const TIP_PRODUCT_IDS = [
  'com.hoqqanen.slab.tip.small',
  'com.hoqqanen.slab.tip.medium',
  'com.hoqqanen.slab.tip.large',
];

export interface TipProduct {
  id: string;
  displayName: string;
  description: string;
  /** Localized, e.g. "$0.99" or "0,99 €". */
  displayPrice: string;
  price: number;
}

export type TipStatus = 'purchased' | 'cancelled' | 'pending';

const inIOSApp = () => typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window && isIOS();

// Dev only: /?tips=preview shows the tip jar with sample prices (for the App Review screenshot).
const PREVIEW = import.meta.env.DEV && typeof window !== 'undefined' &&
  new URLSearchParams(window.location.search).get('tips') === 'preview';
const PREVIEW_PRODUCTS: TipProduct[] = [
  { id: TIP_PRODUCT_IDS[0], displayName: 'Small Thanks', description: 'A small tip to support Slab.', displayPrice: '$1.00', price: 1 },
  { id: TIP_PRODUCT_IDS[1], displayName: 'Big Thanks', description: 'A bigger tip to help make more games.', displayPrice: '$3.00', price: 3 },
  { id: TIP_PRODUCT_IDS[2], displayName: 'Huge Thanks', description: 'A generous tip to help make more games.', displayPrice: '$5.00', price: 5 },
];

let cached: Promise<TipProduct[]> | null = null;

/** The tips for sale, cheapest first. Empty when tips aren't available here. */
export function loadTipProducts(): Promise<TipProduct[]> {
  if (PREVIEW) return Promise.resolve(PREVIEW_PRODUCTS);
  if (!inIOSApp()) return Promise.resolve([]);
  if (!cached) {
    cached = invoke<{ products: TipProduct[] }>('plugin:tip-jar|products', { payload: { ids: TIP_PRODUCT_IDS } })
      .then(r => r.products ?? [])
      .catch(() => { cached = null; return []; });
  }
  return cached;
}

export async function buyTip(id: string): Promise<TipStatus> {
  if (PREVIEW) return 'purchased';
  const r = await invoke<{ status: TipStatus }>('plugin:tip-jar|purchase', { payload: { id } });
  if (r.status === 'purchased') recordTip();
  return r.status;
}

// How many tips this device has sent, for a little thank-you.
const COUNT_KEY = 'slab.tips.count';
export const tipCount = () => Number(localStorage.getItem(COUNT_KEY) || 0) || 0;
const recordTip = () => localStorage.setItem(COUNT_KEY, String(tipCount() + 1));
