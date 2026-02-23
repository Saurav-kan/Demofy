document.addEventListener('DOMContentLoaded', () => {
  const recordBtn = document.getElementById('recordBtn');
  const timestampBtn = document.getElementById('timestampBtn');
  const sampleIntervalInput = document.getElementById('sampleInterval');
  const openOptionsLink = document.getElementById('openOptions');
  const recordUrlInput = document.getElementById('recordUrl');
  const recordTargetRadios = document.querySelectorAll('input[name="recordTarget"]');

  // Toggle URL input visibility
  const updateUrlVisibility = () => {
    const useUrl = document.querySelector('input[name="recordTarget"]:checked')?.value === 'url';
    recordUrlInput.classList.toggle('hidden', !useUrl);
  };
  recordTargetRadios.forEach((r) => r.addEventListener('change', updateUrlVisibility));
  updateUrlVisibility();

  // Load settings
  chrome.storage.local.get(['demofy_settings'], (r) => {
    const s = r.demofy_settings;
    if (s?.sampleInterval) sampleIntervalInput.value = s.sampleInterval;
    if (s?.smoothType != null) document.getElementById('smoothType').checked = s.smoothType;
  });
  document.getElementById('smoothType').addEventListener('change', () => {
    chrome.storage.local.get(['demofy_settings'], (r) => {
      const s = r.demofy_settings || {};
      s.smoothType = document.getElementById('smoothType').checked;
      chrome.storage.local.set({ demofy_settings: s });
    });
  });

  // Check recording state on load
  chrome.runtime.sendMessage({ action: 'getRecordingState' }, (response) => {
    if (response?.recording) {
      recordBtn.textContent = 'Stop Recording';
      recordBtn.classList.add('recording');
      timestampBtn.disabled = false;
    }
  });

  recordBtn.addEventListener('click', () => {
    chrome.runtime.sendMessage({ action: 'getRecordingState' }, (response) => {
      if (response?.recording) {
        chrome.runtime.sendMessage({ action: 'stopRecording' }, (res) => {
          if (res?.success) {
            recordBtn.textContent = 'Start Recording';
            recordBtn.classList.remove('recording');
            timestampBtn.disabled = true;
            openOptionsLink.click();
          } else {
            alert('Failed to stop: ' + (res?.error || 'Unknown error'));
          }
        });
      } else {
        const sampleIntervalMs = parseInt(sampleIntervalInput.value, 10) || 50;
        const smoothType = document.getElementById('smoothType').checked;
        const useUrl = document.querySelector('input[name="recordTarget"]:checked')?.value === 'url';
        let url = null;
        if (useUrl) {
          url = (recordUrlInput.value || '').trim();
          if (!url) {
            alert('Please enter a URL to record.');
            return;
          }
          if (!url.startsWith('http://') && !url.startsWith('https://')) {
            url = 'https://' + url;
          }
        }
        chrome.runtime.sendMessage({
          action: 'startRecording',
          sampleIntervalMs: Math.max(20, Math.min(200, sampleIntervalMs)),
          smoothType,
          url: url || undefined,
        }, (res) => {
          if (res?.success) {
            recordBtn.textContent = 'Stop Recording';
            recordBtn.classList.add('recording');
            timestampBtn.disabled = false;
          } else {
            alert(res?.error || 'Cannot record on this page. Try a regular website (e.g. example.com).');
          }
        });
      }
    });
  });

  timestampBtn.addEventListener('click', () => {
    chrome.runtime.sendMessage({ action: 'addTimestamp', label: '' }, (res) => {
      if (res?.success) {
        timestampBtn.textContent = 'Added!';
        setTimeout(() => { timestampBtn.textContent = 'Add Timestamp'; }, 500);
      }
    });
  });

  openOptionsLink.addEventListener('click', (e) => {
    e.preventDefault();
    chrome.runtime.openOptionsPage();
  });

  document.getElementById('editInPage').addEventListener('click', async (e) => {
    e.preventDefault();
    const result = await chrome.storage.local.get(['demofy_recordings']);
    const list = result.demofy_recordings || [];
    const rec = list[0];
    if (!rec?.recording?.metadata?.url) {
      alert('No recordings. Record something first.');
      return;
    }
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const url = rec.recording.metadata.url;
    const tabs = await chrome.tabs.query({});
    const existing = tabs.find((t) => t.url?.startsWith(url.split('?')[0]));
    const targetTab = existing || await chrome.tabs.create({ url });
    chrome.tabs.update(targetTab.id, { active: true });
    chrome.tabs.sendMessage(targetTab.id, {
      action: 'showInTabEditor',
      recording: rec,
      edits: rec.edits || {},
    }).catch(() => {
      setTimeout(() => chrome.tabs.sendMessage(targetTab.id, {
        action: 'showInTabEditor',
        recording: rec,
        edits: rec.edits || {},
      }), 1500);
    });
  });
});
