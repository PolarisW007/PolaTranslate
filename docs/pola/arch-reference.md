# PolaTranslatePlugin Arch Reference

<!-- POLA_ARCH_REFERENCE_V1 -->

## Project Shape

PolaTranslatePlugin is a Chrome Extension Manifest V3 project for side-by-side webpage translation. It uses native JavaScript and CSS without a bundler.

## Frontend And Extension Architecture

- `manifest.json` declares the MV3 extension, content scripts, background service worker, popup, and options page.
- `content/content.js` runs in webpages, builds the right translation panel, extracts translatable nodes, and performs page/selection translation.
- `popup/popup.html` and `popup/popup.js` show translation status and open the options page.
- `options/options.html` and `options/options.js` manage local user configuration in `chrome.storage.local`.
- `content/extractor.js` and `lib/Readability.js` support main-content extraction.

## Background And API Calls

- `background/service_worker.js` owns extension lifecycle, context menus, keyboard command routing, config reads, and API testing.
- Current translation requests use OpenAI-compatible Chat Completions request and response shapes.
- Some page translation paths still call API directly from `content/content.js`; provider configuration helpers must therefore be available to both content and background scripts.

## Data And State

- User settings live only in `chrome.storage.local`.
- Sensitive provider keys must never be hardcoded in source files, committed to docs, or logged.
- Backward compatibility with existing installs should preserve top-level `apiKey`, `baseUrl`, `model`, `targetLang`, `style`, `customPrompt`, `highlightEnabled`, and `splitRatio` fields.

## Reuse Rules

- Provider changes should reuse the existing OpenAI-compatible request flow whenever possible.
- New provider presets should be centralized in `lib/provider-presets.js`.
- UI changes should extend the existing options card rather than adding another settings entry.

## Known Constraints

- The extension runs without a build step, so shared scripts must work as plain browser/service-worker JavaScript.
- MiMo uses an `api-key` request header for its OpenAI-compatible endpoint; most other supported providers use `Authorization: Bearer`.
- Token-plan endpoints vary by provider and region, so token-plan base URLs must remain editable.
