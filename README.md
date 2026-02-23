# Demofy

A Chrome extension that helps you create the perfect demo video for web products.

## How it works

1. **Record** – Capture your demo session with:
   - Mouse movements (sampled at configurable intervals)
   - Mouse clicks
   - Keyboard inputs
   - Manual timestamps you can add while recording

2. **Edit** – Refine your recording:
   - Adjust mouse positions at specific points
   - Smooth out movements
   - Change cursor speed at different segments
   - Edit keyboard output

3. **Replay** – Click record and the extension replays your session live with all your edits applied.

## Architecture

- **Client-side only** – All processing runs in the Chrome extension (no backend server)
- **Platform** – Chrome extension (Manifest V3)

## Project structure

```
Demofy/
├── manifest.json      # Extension manifest
├── src/
│   ├── background/    # Service worker
│   ├── content/       # Content scripts (injected into pages)
│   ├── popup/         # Extension popup UI
│   └── recorder/      # Recording & replay logic
└── assets/            # Icons, styles
```
