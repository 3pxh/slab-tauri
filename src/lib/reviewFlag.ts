// True only in level review builds (VITE_LEVEL_REVIEW=1 npm run tauri build -- --bundles app).
// Everything about level review is left out of other builds.
export const LEVEL_REVIEW = import.meta.env.VITE_LEVEL_REVIEW === '1';
