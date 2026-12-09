# SLAB!

## [Play](https://slab17.com)
[Play for free online](https://slab17.com) as much as you like, make puzzles, have fun.

## License
Slab 17 by George Hoqqanen is marked CC0 1.0. See [LICENSE](LICENSE) for details.

## About
See [technical teardown](https://www.hoqqanen.com/2025/11/09/slab-technical-teardown/)

## How puzzles work
Everything runs on-device; the app needs no backend.
- Official puzzles are bundled in `src/data/officialPuzzles.json`.
- Progress is stored in `localStorage` (`src/lib/puzzleProgress.ts`).
- Community puzzles live entirely in their share link: `https://slab17.com/p#v1.<base64url(deflate(json))>` (`src/lib/puzzleLink.ts`). Anyone can make one, no account needed, and a link can't be edited or deleted once shared. Every link is validated before it's played.
- Puzzle rules are arbitrary JavaScript, so they only ever run inside QuickJS compiled to WebAssembly, in a Web Worker, with time, memory and stack limits (`src/utils/ruleEngine.ts`, `src/utils/sandbox.ts`).
- `npm run check:puzzles` validates every official puzzle, round-trips them through links, and tests the sandbox.

## Dev
- `npm run tauri dev` to run the app
- `python iconGenerator.py` will take the icon in public/ and regen app icons
- `tauri ios dev --force-ip-prompt` to run on physical ios device (must `npm run dev` as well to run the frontend server), pick the 192.168 address while on same wifi

## Build
- `npm run tauri ios build -- --export-method app-store-connect`
- open the .xcarchive in xcode to distribute (upload to appstore connect)
- Android `npm run tauri android build -- --aab true`
## App Store screenshots

```
npm run screenshots:capture   # headless Chrome → screenshots/iphone, screenshots/ipad
npm run screenshots:upload    # replace the listing's screenshots (add --dry-run to preview)
```

The upload uses an App Store Connect API key from `~/.appstoreconnect` (`hive.env` with
`ASC_KEY_ID`/`ASC_ISSUER_ID`, and `private_keys/AuthKey_<id>.p8`). It edits the version that is
still in Prepare for Submission, creating one from `package.json`'s version if needed, and never
submits for review.
