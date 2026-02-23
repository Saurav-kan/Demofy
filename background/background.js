// Demofy background service worker

const RECORDING_STATE_KEY = 'demofy_recording_state';
const ACTIVE_TAB_KEY = 'demofy_active_tab';
const RECORDINGS_KEY = 'demofy_recordings';

// Listen for recording complete from content script
chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message.action === 'recordingComplete') {
    saveRecording(message.recording).then(() => sendResponse({ success: true })).catch((e) => sendResponse({ success: false, error: e.message }));
    return true;
  }
});

async function saveRecording(recording) {
  const result = await chrome.storage.local.get([RECORDINGS_KEY]);
  const list = result[RECORDINGS_KEY] || [];
  const id = 'rec_' + Date.now();
  const name = 'Recording ' + new Date().toLocaleString();
  list.unshift({ id, name, recording, createdAt: Date.now() });
  await chrome.storage.local.set({ [RECORDINGS_KEY]: list });
}

// Listen for messages from popup and content scripts
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === 'startRecording') {
    handleStartRecording(message, sender, sendResponse);
    return true; // Async response
  }
  if (message.action === 'stopRecording') {
    handleStopRecording(sendResponse);
    return true;
  }
  if (message.action === 'getRecordingState') {
    chrome.storage.local.get([RECORDING_STATE_KEY], (result) => {
      sendResponse({ recording: result[RECORDING_STATE_KEY] || false });
    });
    return true;
  }
  if (message.action === 'addTimestamp') {
    handleAddTimestamp(message, sender, sendResponse);
    return true;
  }
  if (message.action === 'startReplay') {
    handleStartReplay(message, sender, sendResponse);
    return true;
  }
  if (message.action === 'stopReplay') {
    handleStopReplay(sendResponse);
    return true;
  }
});

async function sendMessageWithRetry(tabId, msg, maxRetries = 5) {
  for (let i = 0; i < maxRetries; i++) {
    try {
      await chrome.tabs.sendMessage(tabId, msg);
      return true;
    } catch (_) {
      await new Promise((r) => setTimeout(r, 300));
    }
  }
  return false;
}

async function handleStartRecording(message, sender, sendResponse) {
  try {
    let tabId;

    if (message.url) {
      const newTab = await chrome.tabs.create({ url: message.url, active: true });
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
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab?.id) {
        sendResponse({ success: false, error: 'No active tab' });
        return;
      }
      tabId = tab.id;
    }

    await chrome.storage.local.set({
      [RECORDING_STATE_KEY]: true,
      [ACTIVE_TAB_KEY]: tabId,
    });

    chrome.action.setBadgeText({ text: 'REC', tabId });
    chrome.action.setBadgeBackgroundColor({ color: '#e74c3c', tabId });

    const recordingMsg = {
      action: 'startRecording',
      sampleIntervalMs: message.sampleIntervalMs ?? 50,
      smoothType: message.smoothType ?? false,
    };

    const sent = await sendMessageWithRetry(tabId, recordingMsg);
    if (!sent) {
      await chrome.storage.local.remove([RECORDING_STATE_KEY, ACTIVE_TAB_KEY]);
      chrome.action.setBadgeText({ text: '', tabId });
      sendResponse({ success: false, error: 'Could not start recording. The page may not support it. Try a regular website.' });
      return;
    }

    sendResponse({ success: true });
  } catch (err) {
    sendResponse({ success: false, error: err.message });
  }
}

async function handleStopRecording(sendResponse) {
  try {
    const result = await chrome.storage.local.get([ACTIVE_TAB_KEY]);
    const tabId = result[ACTIVE_TAB_KEY];

    await chrome.storage.local.remove([RECORDING_STATE_KEY, ACTIVE_TAB_KEY]);

    if (tabId) {
      chrome.action.setBadgeText({ text: '', tabId });
      await chrome.tabs.sendMessage(tabId, { action: 'stopRecording' });
    }

    sendResponse({ success: true });
  } catch (err) {
    sendResponse({ success: false, error: err.message });
  }
}

async function handleAddTimestamp(message, sender, sendResponse) {
  try {
    const result = await chrome.storage.local.get([ACTIVE_TAB_KEY]);
    const tabId = result[ACTIVE_TAB_KEY];
    if (!tabId) {
      sendResponse({ success: false, error: 'No active recording' });
      return;
    }
    await chrome.tabs.sendMessage(tabId, {
      action: 'addTimestamp',
      label: message.label || '',
    });
    sendResponse({ success: true });
  } catch (err) {
    sendResponse({ success: false, error: err.message });
  }
}

async function handleStartReplay(message, sender, sendResponse) {
  try {
    const { recording, edits, tabId } = message;
    const targetTabId = tabId || sender?.tab?.id || (await chrome.tabs.query({ active: true, currentWindow: true }))[0]?.id;

    if (!targetTabId) {
      sendResponse({ success: false, error: 'No tab to replay in' });
      return;
    }

    await chrome.tabs.sendMessage(targetTabId, {
      action: 'startReplay',
      recording,
      edits: edits || {},
    });

    sendResponse({ success: true });
  } catch (err) {
    sendResponse({ success: false, error: err.message });
  }
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === 'replayComplete') {
    chrome.runtime.sendMessage({ action: 'demofyReplayComplete' });
    return false;
  }
});

async function handleStopReplay(sendResponse) {
  try {
    const tabs = await chrome.tabs.query({});
    for (const tab of tabs) {
      try {
        await chrome.tabs.sendMessage(tab.id, { action: 'stopReplay' });
      } catch (_) {}
    }
    sendResponse({ success: true });
  } catch (err) {
    sendResponse({ success: false, error: err.message });
  }
}
