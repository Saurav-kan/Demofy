// Demofy in-tab editor - overlay on the page for editing while watching replay

(function () {
  let editorPanel = null;
  let currentRecording = null;
  let currentEdits = {};
  let tickListener = null;
  let endedListener = null;

  chrome.runtime.onMessage.addListener((message) => {
    if (message.action === 'showInTabEditor') {
      showEditor(message.recording, message.edits || {});
    }
    if (message.action === 'hideInTabEditor') {
      hideEditor();
    }
  });

  function showEditor(rec, edits) {
    if (editorPanel) {
      editorPanel.remove();
    }
    currentRecording = rec;
    currentEdits = JSON.parse(JSON.stringify(edits || {}));

    const evts = rec.recording?.events || [];
    const duration = evts.length ? evts[evts.length - 1].timestamp : 0;

    editorPanel = document.createElement('div');
    editorPanel.className = 'demofy-in-tab-editor';
    editorPanel.innerHTML = `
      <div class="demofy-editor-header">
        <span>Demofy – Edit while watching</span>
        <button class="demofy-editor-close">×</button>
      </div>
      <div class="demofy-editor-body">
        <div class="demofy-replay-controls">
          <button id="demofyPlay" class="demofy-btn demofy-btn-primary">▶ Play</button>
          <button id="demofyPause" class="demofy-btn" style="display:none">⏸ Pause</button>
          <button id="demofyStop" class="demofy-btn">⏹ Stop</button>
        </div>
        <div class="demofy-editor-section">
          <label>Timeline <span id="demofyTimeLabel">0 / ${duration}ms</span></label>
          <input type="range" id="demofyScrubber" min="0" max="${Math.max(0, evts.length - 1)}" value="0" step="1">
        </div>
        <div class="demofy-editor-section">
          <label>Event</label>
          <select id="demofyEventSelect"></select>
        </div>
        <div class="demofy-editor-section" id="demofyEditFields"></div>
        <div class="demofy-editor-actions">
          <button id="demofyApplyEdit" class="demofy-btn demofy-btn-primary">Apply</button>
          <button id="demofySaveAndClose" class="demofy-btn">Save & Close</button>
        </div>
      </div>
    `;

    const style = document.createElement('style');
    style.textContent = `
      .demofy-in-tab-editor {
        position: fixed;
        top: 60px;
        right: 16px;
        width: 280px;
        max-height: 80vh;
        background: white;
        border-radius: 12px;
        box-shadow: 0 4px 24px rgba(0,0,0,0.2);
        z-index: 2147483645;
        font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
        font-size: 13px;
        overflow: hidden;
      }
      .demofy-editor-header {
        display: flex;
        justify-content: space-between;
        align-items: center;
        padding: 12px 16px;
        background: #3498db;
        color: white;
        font-weight: 600;
      }
      .demofy-editor-close {
        background: none;
        border: none;
        color: white;
        font-size: 24px;
        cursor: pointer;
        line-height: 1;
      }
      .demofy-editor-body {
        padding: 16px;
        max-height: 400px;
        overflow-y: auto;
      }
      .demofy-editor-section {
        margin-bottom: 12px;
      }
      .demofy-editor-section label {
        display: block;
        font-size: 11px;
        color: #666;
        margin-bottom: 4px;
      }
      .demofy-editor-section select,
      .demofy-editor-section input {
        width: 100%;
        padding: 8px;
        border: 1px solid #ddd;
        border-radius: 6px;
        font-size: 13px;
      }
      .demofy-editor-actions {
        display: flex;
        gap: 8px;
        margin-top: 16px;
      }
      .demofy-btn {
        padding: 8px 16px;
        border: none;
        border-radius: 6px;
        font-size: 13px;
        cursor: pointer;
      }
      .demofy-btn-primary {
        background: #3498db;
        color: white;
      }
      .demofy-replay-controls {
        display: flex;
        gap: 8px;
        margin-bottom: 12px;
      }
      .demofy-replay-controls .demofy-btn {
        flex: 1;
      }
      #demofyScrubber {
        width: 100%;
        margin-top: 4px;
      }
    `;
    editorPanel.appendChild(style);

    document.body.appendChild(editorPanel);

    const playBtn = editorPanel.querySelector('#demofyPlay');
    const pauseBtn = editorPanel.querySelector('#demofyPause');
    const stopBtn = editorPanel.querySelector('#demofyStop');
    const scrubber = editorPanel.querySelector('#demofyScrubber');
    const timeLabel = editorPanel.querySelector('#demofyTimeLabel');

    const updateUI = () => {
      const ctrl = window.__demofyReplayController;
      if (ctrl?.isRunning()) {
        const paused = ctrl.isPaused();
        playBtn.style.display = paused ? 'inline-block' : 'none';
        playBtn.textContent = '▶ Resume';
        pauseBtn.style.display = paused ? 'none' : 'inline-block';
        scrubber.value = ctrl.getIndex();
        const ev = ctrl.getEvents()[ctrl.getIndex()];
        timeLabel.textContent = `${ev?.timestamp ?? 0} / ${ctrl.getDuration()}ms`;
      } else {
        playBtn.style.display = 'inline-block';
        playBtn.textContent = '▶ Play';
        pauseBtn.style.display = 'none';
      }
    };

    playBtn.addEventListener('click', () => {
      const ctrl = window.__demofyReplayController;
      if (ctrl?.isRunning() && ctrl.isPaused()) {
        ctrl.resume();
        playBtn.style.display = 'none';
        pauseBtn.style.display = 'inline-block';
      } else if (!ctrl?.isRunning()) {
        chrome.runtime.sendMessage({
          action: 'startReplay',
          recording: rec.recording,
          edits: currentEdits,
        });
        playBtn.style.display = 'none';
        pauseBtn.style.display = 'inline-block';
      }
    });

    pauseBtn.addEventListener('click', () => {
      window.__demofyReplayController?.pause();
      pauseBtn.style.display = 'none';
      playBtn.style.display = 'inline-block';
      playBtn.textContent = '▶ Resume';
    });

    stopBtn.addEventListener('click', () => {
      chrome.runtime.sendMessage({ action: 'stopReplay' });
      playBtn.style.display = 'inline-block';
      playBtn.textContent = '▶ Play';
      pauseBtn.style.display = 'none';
    });

    scrubber.addEventListener('input', () => {
      const idx = parseInt(scrubber.value, 10);
      window.__demofyReplayController?.seekTo(idx);
      const ctrl = window.__demofyReplayController;
      if (ctrl) {
        const ev = ctrl.getEvents()[idx];
        timeLabel.textContent = `${ev?.timestamp ?? 0} / ${ctrl.getDuration()}ms`;
      }
    });

    tickListener = () => updateUI();
    endedListener = () => {
      playBtn.style.display = 'inline-block';
      playBtn.textContent = '▶ Play';
      pauseBtn.style.display = 'none';
      scrubber.value = 0;
      timeLabel.textContent = `0 / ${duration}ms`;
    };
    document.addEventListener('demofy-replay-tick', tickListener);
    document.addEventListener('demofy-replay-ended', endedListener);

    const allEvts = rec.recording?.events || [];
    const select = editorPanel.querySelector('#demofyEventSelect');
    select.innerHTML = '<option value="">Select event...</option>';
    allEvts.forEach((ev, idx) => {
      if (ev.type === 'mousemove') return;
      const opt = document.createElement('option');
      opt.value = idx;
      opt.textContent = `${ev.type} @ ${ev.timestamp}ms`;
      select.appendChild(opt);
    });

    const editFields = editorPanel.querySelector('#demofyEditFields');
    const renderEditFields = (idx) => {
      if (idx < 0) return;
      const ev = rec.recording.events[idx];
      const pos = currentEdits.position?.[idx] || { x: ev.x, y: ev.y };
      const kbd = currentEdits.keyboard?.[idx] || { key: ev.key };
      editFields.innerHTML = '';
      if (ev.x !== undefined) {
        editFields.innerHTML = `
          <label>X</label><input type="number" id="demofyEditX" value="${pos.x ?? ev.x}">
          <label>Y</label><input type="number" id="demofyEditY" value="${pos.y ?? ev.y}">
        `;
      } else if (ev.key !== undefined) {
        editFields.innerHTML = `
          <label>Key</label><input type="text" id="demofyEditKey" value="${kbd.key ?? ev.key}">
        `;
      } else if (ev.type === 'timestamp') {
        const tsEdit = currentEdits.timestamp?.[idx];
        editFields.innerHTML = `
          <label>Timestamp (ms)</label><input type="number" id="demofyEditTs" value="${tsEdit?.timestamp ?? ev.timestamp}">
          <label>Label</label><input type="text" id="demofyEditLabel" value="${tsEdit?.label ?? ev.label ?? ''}">
        `;
      }
    };

    select.addEventListener('change', () => {
      const idx = parseInt(select.value, 10);
      renderEditFields(idx);
      if (!isNaN(idx) && window.__demofyReplayController?.isPaused()) {
        window.__demofyReplayController.seekTo(idx);
        scrubber.value = idx;
        const ev = rec.recording.events[idx];
        timeLabel.textContent = `${ev?.timestamp ?? 0} / ${duration}ms`;
      }
    });

    editorPanel.querySelector('#demofyApplyEdit').addEventListener('click', () => {
      const idx = parseInt(select.value, 10);
      if (isNaN(idx)) return;
      const ev = rec.recording.events[idx];
      if (ev.x !== undefined) {
        const x = parseFloat(document.getElementById('demofyEditX')?.value);
        const y = parseFloat(document.getElementById('demofyEditY')?.value);
        if (!isNaN(x) && !isNaN(y)) {
          if (!currentEdits.position) currentEdits.position = {};
          currentEdits.position[idx] = { x, y };
        }
      } else if (ev.key !== undefined) {
        const key = document.getElementById('demofyEditKey')?.value;
        if (key != null) {
          if (!currentEdits.keyboard) currentEdits.keyboard = {};
          currentEdits.keyboard[idx] = { key };
        }
      } else if (ev.type === 'timestamp') {
        const ts = parseInt(document.getElementById('demofyEditTs')?.value, 10);
        const label = document.getElementById('demofyEditLabel')?.value ?? '';
        if (!isNaN(ts)) {
          if (!currentEdits.timestamp) currentEdits.timestamp = {};
          currentEdits.timestamp[idx] = { timestamp: ts, label };
        }
      }
      chrome.storage.local.get(['demofy_recordings'], (r) => {
        const list = r.demofy_recordings || [];
        const recItem = list.find((x) => x.id === rec.id);
        if (recItem) {
          recItem.edits = currentEdits;
          chrome.storage.local.set({ demofy_recordings: list });
        }
      });
    });

    editorPanel.querySelector('#demofySaveAndClose').addEventListener('click', () => {
      chrome.storage.local.get(['demofy_recordings'], (r) => {
        const list = r.demofy_recordings || [];
        const recItem = list.find((x) => x.id === rec.id);
        if (recItem) {
          recItem.edits = currentEdits;
          chrome.storage.local.set({ demofy_recordings: list });
        }
      });
      hideEditor();
    });

    editorPanel.querySelector('.demofy-editor-close').addEventListener('click', hideEditor);
  }

  function hideEditor() {
    document.removeEventListener('demofy-replay-tick', tickListener);
    document.removeEventListener('demofy-replay-ended', endedListener);
    if (editorPanel?.parentNode) {
      editorPanel.parentNode.removeChild(editorPanel);
      editorPanel = null;
    }
  }
})();
