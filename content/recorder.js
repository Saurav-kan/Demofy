// Demofy content script - recording and replay

(function () {
  let recording = false;
  let events = [];
  let startTime = 0;
  let sampleIntervalMs = 50;
  let sampleTimer = null;
  let lastMousePos = { x: 0, y: 0 };
  let indicatorEl = null;
  let cursorOverlay = null;
  let recordingListeners = [];

  // Listen for messages from background
  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message.action === 'startRecording') {
      startRecording(message.sampleIntervalMs || 50, message.smoothType || false);
      sendResponse({ success: true });
    } else if (message.action === 'stopRecording') {
      stopRecording(sendResponse);
      return true; // Async
    } else if (message.action === 'addTimestamp') {
      addManualTimestamp(message.label || '');
      sendResponse({ success: true });
    } else if (message.action === 'startReplay') {
      startReplay(message.recording, message.edits || {});
      sendResponse({ success: true });
    } else if (message.action === 'stopReplay') {
      stopReplay();
      sendResponse({ success: true });
    } else if (message.action === 'startVideoCapture') {
      handleVideoCapture(message.recording, message.edits || {}, message.settings || {}, message.recordingId, sendResponse);
      return true; // Async
    }
  });

  let smoothTypeEnabled = false;

  function startRecording(interval, smoothType) {
    if (recording) return;
    recording = true;
    smoothTypeEnabled = smoothType;
    events = [];
    startTime = Date.now();
    sampleIntervalMs = interval;

    showRecordingIndicator();

    // Capture initial viewport and scroll
    const metadata = {
      url: window.location.href,
      viewport: { width: window.innerWidth, height: window.innerHeight },
      sampleIntervalMs,
      recordedAt: new Date().toISOString(),
    };

    events.push({
      type: 'scroll',
      timestamp: 0,
      scrollX: window.scrollX,
      scrollY: window.scrollY,
    });

    // Mouse move sampling
    const captureMouse = () => {
      if (!recording) return;
      events.push({
        type: 'mousemove',
        timestamp: Date.now() - startTime,
        x: lastMousePos.x,
        y: lastMousePos.y,
      });
    };

    const onMouseMove = (e) => { lastMousePos = { x: e.clientX, y: e.clientY }; };
    document.addEventListener('mousemove', onMouseMove, { passive: true });
    recordingListeners.push(() => document.removeEventListener('mousemove', onMouseMove));

    sampleTimer = setInterval(captureMouse, sampleIntervalMs);

    // Clicks
    const onClick = (e) => {
      if (!recording) return;
      const button = ['left', 'middle', 'right'][e.button] || 'left';
      events.push({
        type: 'click',
        timestamp: Date.now() - startTime,
        x: e.clientX,
        y: e.clientY,
        button,
      });
    };
    document.addEventListener('click', onClick, true);
    recordingListeners.push(() => document.removeEventListener('click', onClick, true));

    // Smooth type: on blur of input/textarea, capture final value
    const onBlur = (e) => {
      if (!recording || !smoothTypeEnabled) return;
      const el = e.target;
      if (el.tagName !== 'INPUT' && el.tagName !== 'TEXTAREA') return;
      const val = el.value || '';
      if (val === '') return;
      const rect = el.getBoundingClientRect();
      const x = Math.round(rect.left + rect.width / 2);
      const y = Math.round(rect.top + rect.height / 2);
      events.push({
        type: 'smoothType',
        timestamp: Date.now() - startTime,
        x, y,
        value: val,
      });
    };
    document.addEventListener('blur', onBlur, true);
    recordingListeners.push(() => document.removeEventListener('blur', onBlur, true));

    // Keyboard - capture modifiers and clipboard for paste (Ctrl+V / Cmd+V)
    const onKeyDown = (e) => {
      if (!recording) return;
      if (smoothTypeEnabled) {
        const tag = e.target?.tagName?.toLowerCase();
        if (tag === 'input' || tag === 'textarea') return;
      }
      const ev = {
        type: 'keydown',
        timestamp: Date.now() - startTime,
        key: e.key,
        code: e.code,
        shiftKey: e.shiftKey,
        ctrlKey: e.ctrlKey,
        altKey: e.altKey,
        metaKey: e.metaKey,
      };
      events.push(ev);
      if ((e.ctrlKey || e.metaKey) && (e.key === 'v' || e.key === 'V')) {
        navigator.clipboard?.readText?.().then((text) => {
          ev.pasteContent = text;
        }).catch(() => {});
      }
    };
    document.addEventListener('keydown', onKeyDown, true);
    recordingListeners.push(() => document.removeEventListener('keydown', onKeyDown, true));

    const onKeyUp = (e) => {
      if (!recording) return;
      if (smoothTypeEnabled) {
        const tag = e.target?.tagName?.toLowerCase();
        if (tag === 'input' || tag === 'textarea') return;
      }
      events.push({
        type: 'keyup',
        timestamp: Date.now() - startTime,
        key: e.key,
        code: e.code,
        shiftKey: e.shiftKey,
        ctrlKey: e.ctrlKey,
        altKey: e.altKey,
        metaKey: e.metaKey,
      });
    };
    document.addEventListener('keyup', onKeyUp, true);
    recordingListeners.push(() => document.removeEventListener('keyup', onKeyUp, true));

    // Manual timestamp hotkey (Ctrl+Shift+T)
    const onTimestampKey = (e) => {
      if (!recording) return;
      if (e.ctrlKey && e.shiftKey && e.key === 'T') {
        e.preventDefault();
        addManualTimestamp('');
      }
    };
    document.addEventListener('keydown', onTimestampKey, true);
    recordingListeners.push(() => document.removeEventListener('keydown', onTimestampKey, true));

    // Scroll
    let scrollTimeout;
    const onScroll = () => {
      if (!recording) return;
      clearTimeout(scrollTimeout);
      scrollTimeout = setTimeout(() => {
        events.push({
          type: 'scroll',
          timestamp: Date.now() - startTime,
          scrollX: window.scrollX,
          scrollY: window.scrollY,
        });
      }, 100);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    recordingListeners.push(() => window.removeEventListener('scroll', onScroll));

    // Store metadata for final recording
    window.__demofy_metadata = metadata;
    window.__demofy_captureMouse = captureMouse;
  }

  function addManualTimestamp(label) {
    if (!recording) return;
    events.push({
      type: 'timestamp',
      timestamp: Date.now() - startTime,
      label: label || '',
    });
  }

  function stopRecording(sendResponse) {
    if (!recording) {
      sendResponse?.({ success: false, error: 'Not recording' });
      return;
    }
    recording = false;
    clearInterval(sampleTimer);
    sampleTimer = null;
    recordingListeners.forEach((remove) => remove());
    recordingListeners = [];
    hideRecordingIndicator();

    const metadata = window.__demofy_metadata || {
      url: window.location.href,
      viewport: { width: window.innerWidth, height: window.innerHeight },
      sampleIntervalMs,
      recordedAt: new Date().toISOString(),
    };

    const recordingData = { metadata, events: [...events] };

    chrome.runtime.sendMessage({
      action: 'recordingComplete',
      recording: recordingData,
    }, () => {
      sendResponse?.({ success: true, recording: recordingData });
    });
  }

  function showRecordingIndicator() {
    if (indicatorEl) return;
    indicatorEl = document.createElement('div');
    indicatorEl.className = 'demofy-recording-indicator';
    indicatorEl.textContent = 'Recording';
    document.body.appendChild(indicatorEl);
  }

  function hideRecordingIndicator() {
    if (indicatorEl?.parentNode) {
      indicatorEl.parentNode.removeChild(indicatorEl);
      indicatorEl = null;
    }
  }

  // --- Replay ---
  let replayAborted = false;
  let replayPaused = false;
  let replayResolve = null;
  let replayCurrentIndex = 0;
  let replayProcessedEvents = [];
  let replayRunning = false;
  let replaySeekRequested = false;

  async function handleVideoCapture(recordingData, edits, settings, recordingId, sendResponse) {
    try {
      const format = settings.captureFormat || 'webm';
      const includeAudio = settings.includeAudio ?? false;
      const mimeType = format === 'mp4' ? 'video/mp4' : 'video/webm';
      const supportedMime = MediaRecorder.isTypeSupported(mimeType) ? mimeType : 'video/webm';
      const ext = supportedMime.includes('mp4') ? 'mp4' : 'webm';

      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { displaySurface: 'browser' },
        audio: includeAudio,
        selfBrowserSurface: 'include',
      });

      sendResponse({ success: true });

      const chunks = [];
      const mediaRecorder = new MediaRecorder(stream, { mimeType: supportedMime });
      mediaRecorder.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data);
      };
      mediaRecorder.start(100);

      const onReplayEnd = async () => {
        document.removeEventListener('demofy-replay-ended', onReplayEnd);
        mediaRecorder.stop();
        stream.getTracks().forEach((t) => t.stop());
      };
      mediaRecorder.onstop = async () => {
        const blob = new Blob(chunks, { type: supportedMime });
        const arrayBuffer = await blob.arrayBuffer();
        chrome.runtime.sendMessage({
          action: 'videoCaptureComplete',
          blobData: arrayBuffer,
          mimeType: supportedMime,
          ext,
          recordingId: recordingId || 'recording',
        });
      };

      document.addEventListener('demofy-replay-ended', onReplayEnd);
      startReplay(recordingData, edits);
    } catch (err) {
      sendResponse({ success: false, error: err.message });
    }
  }

  async function replaySmoothType(ev) {
    const el = document.elementFromPoint(ev.x, ev.y);
    const focusable = el ? getFocusableElement(el) : null;
    if (!focusable || (focusable.tagName !== 'INPUT' && focusable.tagName !== 'TEXTAREA')) return;
    focusable.scrollIntoView?.({ block: 'nearest', behavior: 'instant' });
    focusable.focus();
    focusable.value = '';
    focusable.dispatchEvent(new Event('input', { bubbles: true }));
    let msPerChar = ev.msPerChar;
    if (msPerChar == null) {
      try {
        const r = await chrome.storage.local.get(['demofy_settings']);
        msPerChar = r.demofy_settings?.smoothTypeMsPerChar ?? 50;
      } catch (_) { msPerChar = 50; }
    }
    const value = ev.value || '';
    for (let i = 0; i < value.length && !replayAborted && !replayPaused; i++) {
      insertCharIntoElement(focusable, value[i]);
      if (i < value.length - 1) {
        await sleep(msPerChar);
      }
    }
  }

  function startReplay(recordingData, edits) {
    stopReplay();
    replayAborted = false;
    replayPaused = false;
    showCursorOverlay();

    const { metadata, events: evts } = recordingData;
    const corrected = applySmoothTypeTimingCorrection(evts, 50);
    replayProcessedEvents = applyEdits(corrected, edits);

    window.__demofyReplayController = {
      pause: () => { replayPaused = true; },
      resume: () => { replayPaused = false; if (replayResolve) replayResolve(); },
      stop: () => { replayAborted = true; replayPaused = false; if (replayResolve) replayResolve(); },
      seekTo: (index) => {
        const idx = Math.max(0, Math.min(index, replayProcessedEvents.length - 1));
        replayCurrentIndex = idx;
        replaySeekRequested = true;
        if (replayResolve) replayResolve();
        for (let i = 0; i <= idx; i++) {
          const ev = replayProcessedEvents[i];
          if (ev.type === 'scroll') window.scrollTo(ev.scrollX, ev.scrollY);
          if (ev.type === 'mousemove' || ev.type === 'click') moveCursor(ev.x, ev.y);
          if (ev.type === 'smoothType') {
            const el = document.elementFromPoint(ev.x, ev.y);
            const focusable = el ? getFocusableElement(el) : null;
            if (focusable && (focusable.tagName === 'INPUT' || focusable.tagName === 'TEXTAREA')) {
              focusable.focus();
              focusable.value = ev.value || '';
              focusable.dispatchEvent(new Event('input', { bubbles: true }));
            }
          }
        }
      },
      getIndex: () => replayCurrentIndex,
      getEvents: () => replayProcessedEvents,
      getDuration: () => replayProcessedEvents.length ? replayProcessedEvents[replayProcessedEvents.length - 1].timestamp : 0,
      isPaused: () => replayPaused,
      isRunning: () => replayRunning,
    };

    (async function runReplay() {
      if (metadata.url && window.location.href !== metadata.url) {
        window.location.href = metadata.url;
        return;
      }
      replayRunning = true;
      replayCurrentIndex = 0;
      let lastProcessedTimestamp = 0;
      const smoothTypeDone = new Set();

      const isMeaningfulEvent = (e) => e.type === 'click' || e.type === 'keydown' || e.type === 'smoothType';
      while (replayCurrentIndex < replayProcessedEvents.length && !isMeaningfulEvent(replayProcessedEvents[replayCurrentIndex])) {
        const ev = replayProcessedEvents[replayCurrentIndex];
        switch (ev.type) {
          case 'scroll':
            window.scrollTo(ev.scrollX, ev.scrollY);
            break;
          case 'mousemove':
            moveCursor(ev.x, ev.y);
            break;
        }
        lastProcessedTimestamp = ev.timestamp;
        replayCurrentIndex++;
      }

      const findNextSmoothType = (fromIndex) => {
        for (let i = fromIndex + 1; i < replayProcessedEvents.length; i++) {
          if (replayProcessedEvents[i].type === 'smoothType') return i;
          if (replayProcessedEvents[i].type === 'click') return -1;
        }
        return -1;
      };

      while (replayCurrentIndex < replayProcessedEvents.length && !replayAborted) {
        while (replayPaused && !replayAborted) {
          await new Promise((r) => { replayResolve = r; });
        }
        if (replayAborted) break;

        const ev = replayProcessedEvents[replayCurrentIndex];
        const prevTime = lastProcessedTimestamp;
        const delay = ev.timestamp - prevTime;
        if (delay > 0) {
          const chunk = 50;
          let waited = 0;
          while (waited < delay && !replayAborted && !replayPaused && !replaySeekRequested) {
            await sleep(Math.min(chunk, delay - waited));
            waited += chunk;
          }
          if (replayPaused || replaySeekRequested) {
            replaySeekRequested = false;
            continue;
          }
        }
        if (replayAborted) break;

        if (smoothTypeDone.has(replayCurrentIndex)) {
          lastProcessedTimestamp = ev.timestamp;
          replayCurrentIndex++;
          continue;
        }

        switch (ev.type) {
          case 'mousemove':
            moveCursor(ev.x, ev.y);
            lastProcessedTimestamp = ev.timestamp;
            break;
          case 'click': {
            dispatchClick(ev.x, ev.y, ev.button);
            const stIdx = findNextSmoothType(replayCurrentIndex);
            if (stIdx >= 0) {
              const stEv = replayProcessedEvents[stIdx];
              await replaySmoothType(stEv);
              smoothTypeDone.add(stIdx);
              let buffer = 300;
              try {
                const r = await chrome.storage.local.get(['demofy_settings']);
                buffer = r.demofy_settings?.smoothTypeBuffer ?? 300;
              } catch (_) {}
              await sleep(buffer);
              lastProcessedTimestamp = stEv.timestamp;
            } else {
              lastProcessedTimestamp = ev.timestamp;
            }
            break;
          }
          case 'keydown':
            dispatchKey(ev, 'keydown');
            lastProcessedTimestamp = ev.timestamp;
            break;
          case 'keyup':
            dispatchKey(ev, 'keyup');
            lastProcessedTimestamp = ev.timestamp;
            break;
          case 'scroll':
            window.scrollTo(ev.scrollX, ev.scrollY);
            lastProcessedTimestamp = ev.timestamp;
            break;
          case 'smoothType':
            await replaySmoothType(ev);
            lastProcessedTimestamp = ev.timestamp;
            break;
        }
        document.dispatchEvent(new CustomEvent('demofy-replay-tick', { detail: { index: replayCurrentIndex, timestamp: ev.timestamp } }));
        replayCurrentIndex++;
      }

      replayRunning = false;
      hideCursorOverlay();
      window.__demofyReplayController = null;
      document.dispatchEvent(new CustomEvent('demofy-replay-ended'));
      chrome.runtime.sendMessage({ action: 'replayComplete' });
    })();
  }

  function applySmoothTypeTimingCorrection(evts, msPerChar) {
    const mp = msPerChar ?? 50;
    const result = evts.map((e) => ({ ...e }));

    const corrections = [];
    for (let i = 0; i < result.length; i++) {
      const ev = result[i];
      if (ev.type !== 'smoothType') continue;

      let clickIdx = -1;
      for (let j = i - 1; j >= 0; j--) {
        if (result[j].type === 'smoothType') break;
        if (result[j].type === 'click') {
          clickIdx = j;
          break;
        }
      }
      if (clickIdx < 0) continue;

      const margin = (ev.value?.length ?? 0) * mp;
      if (margin <= 0) continue;

      const click = result[clickIdx];
      const newTimestamp = Math.max(click.timestamp, ev.timestamp - margin);
      const shiftAmount = ev.timestamp - newTimestamp;

      corrections.push({
        smoothTypeIdx: i,
        clickIdx,
        shiftAmount,
        newTimestamp,
      });
    }

    const toRemove = new Set();
    for (const c of corrections) {
      result[c.smoothTypeIdx].timestamp = c.newTimestamp;
      for (let i = c.clickIdx + 1; i < c.smoothTypeIdx; i++) {
        if (result[i].type === 'mousemove') toRemove.add(i);
      }
      for (let i = c.smoothTypeIdx + 1; i < result.length; i++) {
        result[i].timestamp = Math.max(0, result[i].timestamp - c.shiftAmount);
      }
    }

    const filtered = result.filter((_, i) => !toRemove.has(i));
    filtered.sort((a, b) => a.timestamp - b.timestamp);
    return filtered;
  }

  function applyEdits(evts, edits) {
    if (!edits || Object.keys(edits).length === 0) return evts;
    let result = evts.map((ev, i) => {
      const key = `${i}`;
      if (edits.position && edits.position[key]) {
        return { ...ev, x: edits.position[key].x, y: edits.position[key].y };
      }
      if (edits.smooth && edits.smooth[key]) {
        return { ...ev, x: edits.smooth[key].x, y: edits.smooth[key].y };
      }
      if (edits.keyboard && edits.keyboard[key]) {
        return { ...ev, ...edits.keyboard[key] };
      }
      if (edits.timestamp && edits.timestamp[key]) {
        return { ...ev, timestamp: edits.timestamp[key].timestamp, label: edits.timestamp[key].label };
      }
      return ev;
    });
    const speed = edits.cursorSpeed?.default ?? 1;
    if (speed !== 1 && result.length > 1) {
      let acc = result[0].timestamp;
      for (let i = 1; i < result.length; i++) {
        const delay = result[i].timestamp - result[i - 1].timestamp;
        acc += delay / speed;
        result[i] = { ...result[i], timestamp: Math.round(acc) };
      }
    }
    return result;
  }

  function moveCursor(x, y) {
    if (cursorOverlay) {
      cursorOverlay.style.left = x + 'px';
      cursorOverlay.style.top = y + 'px';
      cursorOverlay.classList.remove('hidden');
    }
    const el = document.elementFromPoint(x, y);
    if (el) {
      const rect = el.getBoundingClientRect();
      const ev = new MouseEvent('mousemove', {
        clientX: x, clientY: y,
        bubbles: true, cancelable: true,
      });
      el.dispatchEvent(ev);
    }
  }

  function getFocusableElement(el) {
    let node = el;
    while (node) {
      const tag = node.tagName?.toLowerCase();
      const role = node.getAttribute?.('role');
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || tag === 'button' ||
          tag === 'a' && node.href || role === 'textbox' || role === 'button' ||
          node.tabIndex >= 0) {
        return node;
      }
      node = node.parentElement;
    }
    return el;
  }

  function dispatchClick(x, y, button) {
    const el = document.elementFromPoint(x, y);
    const buttonMap = { left: 0, middle: 1, right: 2 };
    const btn = buttonMap[button] ?? 0;
    if (el) {
      ['mousedown', 'mouseup', 'click'].forEach((type) => {
        el.dispatchEvent(new MouseEvent(type, {
          clientX: x, clientY: y, button: btn,
          bubbles: true, cancelable: true,
        }));
      });
      const focusable = getFocusableElement(el);
      if (focusable && typeof focusable.focus === 'function') {
        focusable.scrollIntoView?.({ block: 'nearest', behavior: 'instant' });
        focusable.focus();
      }
    }
  }

  function insertCharIntoElement(el, char) {
    const tag = el.tagName?.toLowerCase();
    if (tag === 'input' || tag === 'textarea') {
      const start = el.selectionStart ?? el.value.length;
      const end = el.selectionEnd ?? el.value.length;
      const val = el.value || '';
      el.value = val.slice(0, start) + char + val.slice(end);
      el.selectionStart = el.selectionEnd = start + char.length;
      el.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    }
    if (el.isContentEditable) {
      document.execCommand('insertText', false, char);
      return true;
    }
    return false;
  }

  function dispatchKey(ev, type) {
    const target = document.activeElement;
    if (type === 'keydown' && ev.pasteContent != null && ev.pasteContent !== '') {
      if (target) {
        const tag = target.tagName?.toLowerCase();
        if (tag === 'input' || tag === 'textarea') {
          const start = target.selectionStart ?? target.value.length;
          const end = target.selectionEnd ?? target.value.length;
          const val = target.value || '';
          target.value = val.slice(0, start) + ev.pasteContent + val.slice(end);
          target.selectionStart = target.selectionEnd = start + ev.pasteContent.length;
          target.dispatchEvent(new Event('input', { bubbles: true }));
          return;
        }
        if (target.isContentEditable) {
          document.execCommand('insertText', false, ev.pasteContent);
          return;
        }
      }
    }
    const isModifier = ['Shift', 'Control', 'Alt', 'Meta'].includes(ev.key);
    const isPrintable = ev.key.length === 1 && !ev.ctrlKey && !ev.altKey && !ev.metaKey;
    if (type === 'keydown' && target && !isModifier) {
      if (isPrintable && insertCharIntoElement(target, ev.key)) {
        target.dispatchEvent(new KeyboardEvent('keydown', {
          key: ev.key, code: ev.code || '', shiftKey: ev.shiftKey || false,
          ctrlKey: ev.ctrlKey || false, altKey: ev.altKey || false, metaKey: ev.metaKey || false,
          bubbles: true, cancelable: true,
        }));
        return;
      }
      if (ev.key === 'Backspace' && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
        const start = target.selectionStart ?? 0;
        const end = target.selectionEnd ?? 0;
        if (start > 0 || end > start) {
          const val = target.value || '';
          const newStart = end > start ? start : start - 1;
          target.value = val.slice(0, newStart) + val.slice(end);
          target.selectionStart = target.selectionEnd = newStart;
          target.dispatchEvent(new Event('input', { bubbles: true }));
          return;
        }
      }
      if (ev.key === 'Enter' && target.tagName === 'TEXTAREA') {
        insertCharIntoElement(target, '\n');
        return;
      }
    }
    const opts = {
      key: ev.key,
      code: ev.code || '',
      shiftKey: ev.shiftKey || false,
      ctrlKey: ev.ctrlKey || false,
      altKey: ev.altKey || false,
      metaKey: ev.metaKey || false,
      bubbles: true,
      cancelable: true,
    };
    target?.dispatchEvent(new KeyboardEvent(type, opts));
    document.dispatchEvent(new KeyboardEvent(type, opts));
  }

  function showCursorOverlay() {
    if (cursorOverlay) return;
    cursorOverlay = document.createElement('div');
    cursorOverlay.className = 'demofy-cursor-overlay';
    cursorOverlay.style.position = 'fixed';
    cursorOverlay.style.left = '-100px';
    cursorOverlay.style.top = '-100px';
    document.body.appendChild(cursorOverlay);

    const stopBtn = document.createElement('button');
    stopBtn.className = 'demofy-stop-replay';
    stopBtn.textContent = 'Stop Replay';
    stopBtn.addEventListener('click', () => {
      stopReplay();
      if (stopBtn.parentNode) stopBtn.parentNode.removeChild(stopBtn);
    });
    document.body.appendChild(stopBtn);
  }

  function hideCursorOverlay() {
    if (cursorOverlay?.parentNode) {
      cursorOverlay.parentNode.removeChild(cursorOverlay);
      cursorOverlay = null;
    }
    const stopBtn = document.querySelector('.demofy-stop-replay');
    if (stopBtn?.parentNode) stopBtn.parentNode.removeChild(stopBtn);
  }

  function stopReplay() {
    replayAborted = true;
    replayPaused = false;
    if (replayResolve) replayResolve();
    hideCursorOverlay();
    window.__demofyReplayController = null;
  }

  function sleep(ms) {
    return new Promise((r) => setTimeout(r, ms));
  }
})();
