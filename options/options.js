// Demofy options page - recordings list, editor, settings

const RECORDINGS_KEY = 'demofy_recordings';
const SETTINGS_KEY = 'demofy_settings';

let recordings = [];
let currentRecording = null;
let currentEdits = {};
let editHistory = [];
let historyIndex = -1;

// DOM elements
const navRecordings = document.getElementById('navRecordings');
const navEditor = document.getElementById('navEditor');
const navSettings = document.getElementById('navSettings');
const recordingsView = document.getElementById('recordingsView');
const editorView = document.getElementById('editorView');
const settingsView = document.getElementById('settingsView');
const recordingsList = document.getElementById('recordingsList');
const noRecordings = document.getElementById('noRecordings');
const importBtn = document.getElementById('importBtn');
const importInput = document.getElementById('importInput');
const editorPlaceholder = document.getElementById('editorPlaceholder');
const editorContent = document.getElementById('editorContent');
const backToList = document.getElementById('backToList');
const editorTitle = document.getElementById('editorTitle');
const replayBtn = document.getElementById('replayBtn');
const recordVideoBtn = document.getElementById('recordVideoBtn');
const exportBtn = document.getElementById('exportBtn');
const timeline = document.getElementById('timeline');
const zoomIn = document.getElementById('zoomIn');
const zoomOut = document.getElementById('zoomOut');
const zoomLabel = document.getElementById('zoomLabel');
const eventList = document.getElementById('eventList');
const editPanel = document.getElementById('editPanel');

// Navigation
navRecordings.addEventListener('click', () => showView('recordings'));
navEditor.addEventListener('click', () => showView('editor'));
navSettings.addEventListener('click', () => showView('settings'));

function showView(name) {
  navRecordings.classList.toggle('active', name === 'recordings');
  navEditor.classList.toggle('active', name === 'editor');
  navSettings.classList.toggle('active', name === 'settings');
  recordingsView.classList.toggle('active', name === 'recordings');
  editorView.classList.toggle('active', name === 'editor');
  settingsView.classList.toggle('active', name === 'settings');
  if (name === 'recordings') loadRecordings();
  if (name === 'settings') loadSettings();
}

// Load recordings from storage
async function loadRecordings() {
  const result = await chrome.storage.local.get([RECORDINGS_KEY]);
  recordings = result[RECORDINGS_KEY] || [];
  renderRecordingsList();
}

function renderRecordingsList() {
  recordingsList.innerHTML = '';
  noRecordings.style.display = recordings.length ? 'none' : 'block';

  recordings.forEach((rec) => {
    const li = document.createElement('li');
    li.className = 'recording-item';
    const duration = getDuration(rec.recording);
    li.innerHTML = `
      <div>
        <div class="name">${escapeHtml(rec.name)}</div>
        <div class="meta">${escapeHtml(rec.recording.metadata?.url || '')} · ${duration}</div>
      </div>
      <div class="actions">
        <button class="btn btn-secondary btn-small" data-action="rename" data-id="${rec.id}">Rename</button>
        <button class="btn btn-secondary btn-small" data-action="delete" data-id="${rec.id}">Delete</button>
      </div>
    `;
    li.addEventListener('click', (e) => {
      if (!e.target.closest('.actions')) openEditor(rec);
    });
    li.querySelector('[data-action="rename"]').addEventListener('click', (e) => {
      e.stopPropagation();
      renameRecording(rec.id);
    });
    li.querySelector('[data-action="delete"]').addEventListener('click', (e) => {
      e.stopPropagation();
      deleteRecording(rec.id);
    });
    recordingsList.appendChild(li);
  });
}

function getDuration(recording) {
  const evts = recording?.events || [];
  if (evts.length === 0) return '0s';
  const last = evts[evts.length - 1];
  const sec = Math.round(last.timestamp / 1000);
  return `${sec}s`;
}

function openEditor(rec) {
  saveCurrentEdits();
  currentRecording = rec;
  currentEdits = JSON.parse(JSON.stringify(rec.edits || {}));
  editHistory = [JSON.parse(JSON.stringify(currentEdits))];
  historyIndex = 0;
  showView('editor');
  editorPlaceholder.classList.add('hidden');
  editorContent.classList.remove('hidden');
  editorTitle.textContent = rec.name;
  renderEditor();
}

function renderEditor() {
  const { recording } = currentRecording;
  const evts = recording.events || [];
  const duration = evts.length ? evts[evts.length - 1].timestamp : 0;

  // Timeline
  renderTimeline(evts, duration);

  // Event list
  renderEventList(evts);

  // Edit panel placeholder
  editPanel.innerHTML = '<p class="edit-hint">Select an event to edit</p>';
}

let timelineZoom = 1;

function renderTimeline(evts, duration) {
  timeline.innerHTML = '';
  const maxT = duration || 1000;
  const width = Math.max(timeline.offsetWidth, 400);
  const scale = (width / maxT) * timelineZoom;

  const track = document.createElement('div');
  track.className = 'timeline-track';
  track.style.cssText = `width:${maxT * scale}px; height:60px; position:relative; background:#f0f0f0; border-radius:4px;`;

  evts.forEach((ev, i) => {
    if (ev.type === 'mousemove') return; // Skip mousemove for visual clarity
    const left = (ev.timestamp / maxT) * (maxT * scale);
    const dot = document.createElement('div');
    dot.className = 'timeline-dot';
    dot.style.cssText = `position:absolute; left:${left}px; top:50%; transform:translateY(-50%); width:6px; height:6px; border-radius:50%; background:#3498db; cursor:pointer;`;
    dot.title = `${ev.type} @ ${ev.timestamp}ms`;
    dot.dataset.index = String(i);
    dot.addEventListener('click', () => selectEvent(i));
    track.appendChild(dot);
  });

  timeline.appendChild(track);
}

function renderEventList(evts) {
  eventList.innerHTML = '';
  evts.forEach((ev, i) => {
    if (ev.type === 'mousemove') return;
    const div = document.createElement('div');
    div.className = 'event-item';
    div.dataset.index = String(i);
    const details = formatEventDetails(ev);
    div.innerHTML = `<span class="type">${ev.type}</span><span class="time">${ev.timestamp}ms</span>${details ? ` · ${details}` : ''}`;
    div.addEventListener('click', () => selectEvent(i));
    eventList.appendChild(div);
  });
}

function formatEventDetails(ev) {
  if (ev.type === 'click') return `(${ev.x}, ${ev.y})`;
  if (ev.type === 'keydown' || ev.type === 'keyup') return ev.key;
  if (ev.type === 'scroll') return `(${ev.scrollX}, ${ev.scrollY})`;
  if (ev.type === 'timestamp') return ev.label || '(marker)';
  return '';
}

let selectedEventIndex = -1;

function selectEvent(index) {
  selectedEventIndex = index;
  document.querySelectorAll('.event-item').forEach((el, i) => {
    el.classList.toggle('selected', parseInt(el.dataset.index, 10) === index);
  });
  const ev = currentRecording.recording.events[index];
  renderEditPanel(ev, index);
}

function renderEditPanel(ev, index) {
  editPanel.innerHTML = '';

  const title = document.createElement('h4');
  title.textContent = `Event: ${ev.type} @ ${ev.timestamp}ms`;
  editPanel.appendChild(title);

  if (ev.type === 'mousemove' || ev.type === 'click') {
    const xInput = document.createElement('input');
    xInput.type = 'number';
    xInput.value = ev.x;
    xInput.placeholder = 'X';
    const yInput = document.createElement('input');
    yInput.type = 'number';
    yInput.value = ev.y;
    yInput.placeholder = 'Y';
    const applyBtn = document.createElement('button');
    applyBtn.className = 'btn btn-primary';
    applyBtn.textContent = 'Apply';
    applyBtn.addEventListener('click', () => {
      applyPositionEdit(index, parseFloat(xInput.value), parseFloat(yInput.value));
    });
    editPanel.appendChild(xInput);
    editPanel.appendChild(yInput);
    editPanel.appendChild(applyBtn);
  }

  if (ev.type === 'keydown' || ev.type === 'keyup') {
    const keyInput = document.createElement('input');
    keyInput.type = 'text';
    keyInput.value = ev.key;
    keyInput.placeholder = 'Key';
    const applyBtn = document.createElement('button');
    applyBtn.className = 'btn btn-primary';
    applyBtn.textContent = 'Apply';
    applyBtn.addEventListener('click', () => {
      applyKeyboardEdit(index, keyInput.value);
    });
    editPanel.appendChild(keyInput);
    editPanel.appendChild(applyBtn);
  }
}

function applyPositionEdit(index, x, y) {
  if (!currentEdits.position) currentEdits.position = {};
  currentEdits.position[index] = { x, y };
  pushHistory();
  renderEditor();
  selectEvent(index);
}

function applyKeyboardEdit(index, key) {
  if (!currentEdits.keyboard) currentEdits.keyboard = {};
  currentEdits.keyboard[index] = { key };
  pushHistory();
  renderEditor();
  selectEvent(index);
}

function pushHistory() {
  editHistory = editHistory.slice(0, historyIndex + 1);
  editHistory.push(JSON.parse(JSON.stringify(currentEdits)));
  historyIndex = editHistory.length - 1;
}

function undo() {
  if (historyIndex <= 0) return;
  historyIndex--;
  currentEdits = JSON.parse(JSON.stringify(editHistory[historyIndex]));
  renderEditor();
  if (selectedEventIndex >= 0) selectEvent(selectedEventIndex);
}

function redo() {
  if (historyIndex >= editHistory.length - 1) return;
  historyIndex++;
  currentEdits = JSON.parse(JSON.stringify(editHistory[historyIndex]));
  renderEditor();
  if (selectedEventIndex >= 0) selectEvent(selectedEventIndex);
}

// Back to list
backToList.addEventListener('click', () => {
  saveCurrentEdits();
  editorPlaceholder.classList.remove('hidden');
  editorContent.classList.add('hidden');
  showView('recordings');
});

async function saveCurrentEdits() {
  if (!currentRecording) return;
  const rec = recordings.find((r) => r.id === currentRecording.id);
  if (rec) rec.edits = currentEdits;
  await chrome.storage.local.set({ [RECORDINGS_KEY]: recordings });
}

// Stop Replay
document.getElementById('stopReplayBtn').addEventListener('click', () => {
  chrome.runtime.sendMessage({ action: 'stopReplay' });
  document.getElementById('stopReplayBtn').style.display = 'none';
});

// Edit in Page - open tab with recording URL and show in-tab editor
document.getElementById('editInPageBtn').addEventListener('click', async () => {
  if (!currentRecording) return;
  const url = currentRecording.recording.metadata?.url;
  if (!url) {
    alert('Recording has no URL.');
    return;
  }
  const tabs = await chrome.tabs.query({});
  const existing = tabs.find((t) => t.url && t.url.startsWith(url.split('?')[0]));
  const targetTab = existing || await chrome.tabs.create({ url });
  const tabId = targetTab?.id;
  if (tabId) {
    chrome.tabs.update(tabId, { active: true });
    const sendEditor = () => chrome.tabs.sendMessage(tabId, {
      action: 'showInTabEditor',
      recording: currentRecording,
      edits: currentEdits,
    });
    sendEditor().catch(() => {
      chrome.tabs.onUpdated.addListener(function waitForLoad(id, info) {
        if (id === tabId && info.status === 'complete') {
          chrome.tabs.onUpdated.removeListener(waitForLoad);
          setTimeout(sendEditor, 300);
        }
      });
    });
  }
});

// Replay
replayBtn.addEventListener('click', async () => {
  if (!currentRecording) return;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab) {
    alert('Please open the target page in a tab first.');
    return;
  }
  const url = currentRecording.recording.metadata?.url;
  const doReplay = (tabId) => {
    document.getElementById('stopReplayBtn').style.display = 'inline-block';
    chrome.runtime.sendMessage({
      action: 'startReplay',
      recording: currentRecording.recording,
      edits: currentEdits,
      tabId,
    }, (res) => {
      if (chrome.runtime.lastError || !res?.success) {
        alert('Replay failed. Make sure the page has loaded.');
        document.getElementById('stopReplayBtn').style.display = 'none';
      }
    });
  };
  if (url && tab.url !== url) {
    const newTab = await chrome.tabs.create({ url });
    chrome.tabs.onUpdated.addListener(function listener(id, info) {
      if (id === newTab.id && info.status === 'complete') {
        chrome.tabs.onUpdated.removeListener(listener);
        setTimeout(() => doReplay(newTab.id), 500);
      }
    });
  } else {
    doReplay(tab.id);
  }
});

// Record video - getDisplayMedia runs in the tab so picker appears on that tab
recordVideoBtn.addEventListener('click', async () => {
  if (!currentRecording) return;
  const url = currentRecording.recording.metadata?.url;
  const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const tabs = await chrome.tabs.query({});
  const baseUrl = url ? url.split('?')[0] : '';
  const existingTab = baseUrl ? tabs.find((t) => t.url && t.url.startsWith(baseUrl)) : null;

  let tabId;
  if (url && !existingTab) {
    const newTab = await chrome.tabs.create({ url, active: true });
    tabId = newTab.id;
    await new Promise((resolve) => {
      const listener = (id, info) => {
        if (id === tabId && info.status === 'complete') {
          chrome.tabs.onUpdated.removeListener(listener);
          resolve();
        }
      };
      chrome.tabs.onUpdated.addListener(listener);
      if (newTab.status === 'complete') {
        chrome.tabs.onUpdated.removeListener(listener);
        resolve();
      }
    });
    await new Promise((r) => setTimeout(r, 500));
  } else {
    tabId = existingTab?.id || activeTab?.id || (await chrome.tabs.query({ active: true, currentWindow: true }))[0]?.id;
    if (!tabId) {
      alert('Open the target page in a tab first.');
      return;
    }
    chrome.tabs.update(tabId, { active: true });
  }

  const result = await chrome.storage.local.get(['demofy_settings']);
  const settings = result?.demofy_settings || {};

  recordVideoBtn.textContent = 'Recording...';
  recordVideoBtn.disabled = true;
  document.getElementById('stopReplayBtn').style.display = 'inline-block';

  chrome.tabs.sendMessage(tabId, {
    action: 'startVideoCapture',
    recording: currentRecording.recording,
    edits: currentEdits,
    settings,
    recordingId: currentRecording.id,
  }, (res) => {
    if (chrome.runtime.lastError || res?.success === false) {
      recordVideoBtn.textContent = 'Record Video';
      recordVideoBtn.disabled = false;
      document.getElementById('stopReplayBtn').style.display = 'none';
      const err = res?.error || chrome.runtime.lastError?.message || '';
      if (err && !err.toLowerCase().includes('cancel') && !err.includes('user')) {
        alert(err);
      }
    }
  });
});

chrome.runtime.onMessage.addListener(async (message) => {
  if (message.action === 'demofyReplayComplete') {
    document.getElementById('stopReplayBtn').style.display = 'none';
  }
  if (message.action === 'videoCaptureComplete') {
    document.getElementById('stopReplayBtn').style.display = 'none';
    const blob = new Blob([message.blobData], { type: message.mimeType });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `demofy-${message.recordingId || 'recording'}.${message.ext || 'webm'}`;
    a.click();
    URL.revokeObjectURL(a.href);
    recordVideoBtn.textContent = 'Record Video';
    recordVideoBtn.disabled = false;
  }
});

// Export
exportBtn.addEventListener('click', () => {
  if (!currentRecording) return;
  const data = JSON.stringify(currentRecording.recording, null, 2);
  const blob = new Blob([data], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `demofy-${currentRecording.id}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
});

// Import
importBtn.addEventListener('click', () => importInput.click());
importInput.addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  const text = await file.text();
  try {
    const recording = JSON.parse(text);
    const id = 'rec_' + Date.now();
    const name = file.name.replace(/\.json$/i, '') || 'Imported recording';
    recordings.unshift({ id, name, recording, createdAt: Date.now() });
    await chrome.storage.local.set({ [RECORDINGS_KEY]: recordings });
    loadRecordings();
  } catch (err) {
    alert('Invalid JSON file');
  }
  importInput.value = '';
});

// Delete
async function deleteRecording(id) {
  if (!confirm('Delete this recording?')) return;
  recordings = recordings.filter((r) => r.id !== id);
  await chrome.storage.local.set({ [RECORDINGS_KEY]: recordings });
  loadRecordings();
  if (currentRecording?.id === id) {
    editorPlaceholder.classList.remove('hidden');
    editorContent.classList.add('hidden');
    currentRecording = null;
  }
}

// Rename
function renameRecording(id) {
  const rec = recordings.find((r) => r.id === id);
  if (!rec) return;
  const name = prompt('Recording name:', rec.name);
  if (name != null && name.trim()) {
    rec.name = name.trim();
    chrome.storage.local.set({ [RECORDINGS_KEY]: recordings });
    renderRecordingsList();
  }
}

// Timeline zoom
zoomIn.addEventListener('click', () => {
  timelineZoom = Math.min(4, timelineZoom + 0.5);
  zoomLabel.textContent = Math.round(timelineZoom * 100) + '%';
  if (currentRecording) renderEditor();
});

zoomOut.addEventListener('click', () => {
  timelineZoom = Math.max(0.25, timelineZoom - 0.5);
  zoomLabel.textContent = Math.round(timelineZoom * 100) + '%';
  if (currentRecording) renderEditor();
});

// Undo/Redo
document.getElementById('undoBtn').addEventListener('click', undo);
document.getElementById('redoBtn').addEventListener('click', redo);

// Smooth segment - interpolate mousemove between two points
document.getElementById('smoothBtn').addEventListener('click', () => {
  if (!currentRecording) return;
  const startIdx = selectedEventIndex >= 0 ? selectedEventIndex : 0;
  const count = prompt('Number of events to smooth (default 20):', '20');
  const n = count ? parseInt(count, 10) : 20;
  const endIdx = Math.min(startIdx + Math.max(2, n), currentRecording.recording.events.length - 1);
  if (endIdx <= startIdx) {
    alert('Need at least 2 events in range');
    return;
  }
  smoothSegment(startIdx, endIdx);
});

function smoothSegment(startIdx, endIdx) {
  const evts = currentRecording.recording.events;
  const slice = evts.slice(startIdx, endIdx + 1);
  const points = slice.map((e, i) => ({ ...e, _idx: startIdx + i })).filter((e) => e.x !== undefined);
  if (points.length < 3) {
    alert('Need at least 3 position events in segment');
    return;
  }
  const smoothed = bezierSmooth(points);
  if (!currentEdits.smooth) currentEdits.smooth = {};
  points.forEach((p, i) => {
    currentEdits.smooth[p._idx] = { x: smoothed[i].x, y: smoothed[i].y };
  });
  pushHistory();
  renderEditor();
}

function bezierSmooth(points) {
  if (points.length < 3) return points;
  const result = [];
  for (let i = 0; i < points.length; i++) {
    const prev = points[Math.max(0, i - 1)];
    const curr = points[i];
    const next = points[Math.min(points.length - 1, i + 1)];
    const x = 0.25 * prev.x + 0.5 * curr.x + 0.25 * next.x;
    const y = 0.25 * prev.y + 0.5 * curr.y + 0.25 * next.y;
    result.push({ x, y, timestamp: curr.timestamp });
  }
  return result;
}

// Cursor speed
document.getElementById('speedBtn').addEventListener('click', () => {
  const speed = prompt('Cursor speed multiplier (0.5 - 2):', '1');
  if (speed == null) return;
  const val = parseFloat(speed);
  if (isNaN(val) || val < 0.25 || val > 2) {
    alert('Enter a number between 0.25 and 2');
    return;
  }
  if (!currentEdits.cursorSpeed) currentEdits.cursorSpeed = {};
  currentEdits.cursorSpeed.default = val;
  pushHistory();
  renderEditor();
});

// Trim
document.getElementById('trimBtn').addEventListener('click', () => {
  const start = prompt('Trim start (ms):', '0');
  const end = prompt('Trim end (ms, or leave blank for full length):', '');
  if (start == null) return;
  const startMs = parseInt(start, 10) || 0;
  const evts = currentRecording.recording.events;
  const endMs = end ? parseInt(end, 10) : (evts.length ? evts[evts.length - 1].timestamp : 0);
  const trimmed = evts.filter((e) => e.timestamp >= startMs && e.timestamp <= endMs);
  const offset = trimmed[0]?.timestamp || 0;
  const adjusted = trimmed.map((e) => ({ ...e, timestamp: e.timestamp - offset }));
  currentRecording.recording.events = adjusted;
  currentEdits = {};
  pushHistory();
  renderEditor();
});

// Settings
function loadSettings() {
  chrome.storage.local.get([SETTINGS_KEY], (result) => {
    const s = result[SETTINGS_KEY] || {};
    document.getElementById('settingSampleInterval').value = s.sampleInterval ?? 50;
    document.getElementById('settingTimestampHotkey').value = s.timestampHotkey ?? 'Ctrl+Shift+T';
    document.getElementById('settingCursorSpeed').value = s.cursorSpeed ?? 1;
    document.getElementById('settingCaptureFormat').value = s.captureFormat ?? 'webm';
    document.getElementById('settingIncludeAudio').checked = s.includeAudio ?? false;
    document.getElementById('settingSmoothTypeMsPerChar').value = s.smoothTypeMsPerChar ?? 50;
    document.getElementById('settingSmoothTypeBuffer').value = s.smoothTypeBuffer ?? 300;
  });
}

document.querySelectorAll('#settingsView input, #settingsView select').forEach((el) => {
  el.addEventListener('change', saveSettings);
});

function saveSettings() {
  const s = {
    sampleInterval: parseInt(document.getElementById('settingSampleInterval').value, 10) || 50,
    timestampHotkey: document.getElementById('settingTimestampHotkey').value || 'Ctrl+Shift+T',
    cursorSpeed: parseFloat(document.getElementById('settingCursorSpeed').value) || 1,
    captureFormat: document.getElementById('settingCaptureFormat').value || 'webm',
    includeAudio: document.getElementById('settingIncludeAudio').checked,
    smoothTypeMsPerChar: parseInt(document.getElementById('settingSmoothTypeMsPerChar').value, 10) || 50,
    smoothTypeBuffer: parseInt(document.getElementById('settingSmoothTypeBuffer').value, 10) || 300,
  };
  chrome.storage.local.set({ [SETTINGS_KEY]: s });
}

function escapeHtml(s) {
  const div = document.createElement('div');
  div.textContent = s;
  return div.innerHTML;
}

// Listen for new recording when options opens after stop
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes[RECORDINGS_KEY]) {
    recordings = changes[RECORDINGS_KEY].newValue || [];
    renderRecordingsList();
  }
});

// Init
loadRecordings();
zoomLabel.textContent = '100%';
