# Writer Bro V2.1 — development branch

Kannada-first screenplay editing. This branch is for testing only; **do not deploy or merge into main until reviewed**.

## Source audit / baseline
V1 snapshot: `61e4bc0252c9fb3bb1424990c48340e49bad5a72` (backup branch `writer-bro-v1-backup`). V1 is a static HTML/CSS/JS app, with a flat list of typed blocks, one browser-local draft, HTML-based Word .doc and browser print PDF. Enter after a heading incorrectly creates another heading. Local edits to structure did not always save immediately. The old import assigned parsed objects before validating them. Existing PWA registration is disabled, and the domain and verification files are retained without changes.

## V2.1 changes
- Stable scene IDs, heading/typed body blocks, independent synopsis and intention.
- Scene list with drag-and-drop and accessible up/down controls; scene insertion after the selected scene.
- One-line order workspace synchronized with the screenplay. Metadata is stored once.
- Smart Enter transitions and existing six format choices; Tab cycles paragraph types; Tab from a heading inserts an action block; Ctrl+1–6 switch formatting while writing. A heading is a permanent scene anchor; selecting a non-heading format on it inserts a body paragraph. Converting a body paragraph to a heading splits the current scene, retaining trailing blocks.
- Undo/redo, local autosave, recovery copy before New/Open/Recover, validation before import, non-destructive migration from older drafts.
- V2.1 uses a separate local storage key, preserving V1's `writerbro-kannada-v2` draft when first migrated. WBS exports include versioned scenes plus a flattened block array for V1 readers; V1 cannot display new scene metadata, and re-saving in V1 may lose it. Download the original file before editing in either version.
- Kannada Unicode, original black-and-gold branding and Word/print PDF controls retained. Word remains HTML-based .doc, not native .docx. Pagination is layout-based; final export quality needs real-world proofreading, especially long paragraphs and Kannada fonts. No cloud login, multi-project dashboard, collaboration or AI in V2.1.

## Local preview
Run `python -m http.server 8000` from this directory and open `http://localhost:8000`. The app requires no build or server-side dependencies. Use a different port/origin from any production site while testing.

## Tests
- `node --test tests/model.test.cjs`
- Browser integration: install Playwright in a development environment (`npm install --no-save playwright`, then `npx playwright install chromium`), and run `node tests/browser.test.cjs`. To use a system Chromium installation, set `CHROMIUM_PATH` to its executable. Tests cover editor, outline, drag/drop, Kannada, reload, import/export, recovery and mobile controls.
- `node --check app.js && node --check model.js`

Offline recovery here means browser-local storage, not guaranteed offline loading or cross-device backup. Download .wbs files regularly. The recovery slot is a single previous draft, not version history.
