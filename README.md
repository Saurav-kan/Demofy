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

## Recording format

All timestamped behaviors are stored in JSON. Each event has a `timestamp` (ms from recording start) and event-specific fields:

| Event type   | Timestamp | Fields                          |
|-------------|-----------|----------------------------------|
| `mousemove` | ✓         | `x`, `y`                         |
| `click`     | ✓         | `x`, `y`, `button`               |
| `keydown`   | ✓         | `key`, `code`                    |
| `keyup`     | ✓         | `key`, `code`                    |
| `timestamp` | ✓         | `label` (user-added marker)      |
| `scroll`    | ✓         | `scrollX`, `scrollY`             |

See `recording-schema.json` and `recording-example.json` for the full structure.

## Project structure

```
Demofy/
├── manifest.json         # Extension manifest
├── recording-schema.json  # JSON schema for recording format
├── recording-example.json # Example recording
├── background/           # Service worker
├── content/              # Content scripts (recording + replay)
├── popup/                # Extension popup UI
├── options/              # Full editor (recordings list, timeline, edits)
└── assets/               # Icons
```

## Installation

1. Open `chrome://extensions`
2. Enable "Developer mode"
3. Click "Load unpacked"
4. Select the Demofy folder
