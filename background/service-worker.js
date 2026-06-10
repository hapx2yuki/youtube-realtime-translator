// YouTube リアルタイム日本語字幕 - background service worker
// 翻訳 API 呼び出し、字幕ログの保存、設定の読み書きを担当する。

// 設定のデフォルト値
const DEFAULT_SETTINGS = {
  enabled: true,
  showOriginal: true,
  fontSize: 20
};

const SETTINGS_KEY = 'ytrt_settings';
const LOGS_KEY = 'ytrt_logs';

// storage への read-modify-write を直列化するためのキュー。
// YTRT_LOG_ADD などが短時間に連続到着しても lost update が起きないようにする。
let writeQueue = Promise.resolve();
function enqueueWrite(task) {
  // 前のタスクが失敗しても次のタスクは実行する
  const run = writeQueue.then(task, task);
  writeQueue = run.then(
    () => undefined,
    () => undefined
  );
  return run;
}

// 英文を日本語へ翻訳する（Google 翻訳の非公式エンドポイント）
async function translateText(text) {
  const url =
    'https://translate.googleapis.com/translate_a/single' +
    '?client=gtx&sl=en&tl=ja&dt=t&q=' +
    encodeURIComponent(text);
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error('翻訳 API エラー: HTTP ' + res.status);
  }
  const data = await res.json();
  // 応答は JSON 配列。data[0] の各要素の [0] を連結したものが訳文
  if (!Array.isArray(data) || !Array.isArray(data[0])) {
    throw new Error('翻訳 API の応答形式が不正です');
  }
  let ja = '';
  for (const seg of data[0]) {
    if (Array.isArray(seg) && typeof seg[0] === 'string') {
      ja += seg[0];
    }
  }
  return ja;
}

// 字幕ログを 1 件追加する（直前エントリと en が同一なら追加しない）
// get→修正→set の競合を避けるため writeQueue で直列化する
function addLogEntry(entry) {
  return enqueueWrite(() => doAddLogEntry(entry));
}

async function doAddLogEntry(entry) {
  const stored = await chrome.storage.local.get(LOGS_KEY);
  const logs = stored[LOGS_KEY] || {};

  if (!logs[entry.videoId]) {
    // この動画のセッションがまだ無ければ作成する
    logs[entry.videoId] = {
      videoTitle: entry.videoTitle,
      url: entry.url,
      startedAt: entry.wallTime,
      entries: []
    };
  }

  const session = logs[entry.videoId];
  const last = session.entries[session.entries.length - 1];
  if (last && last.en === entry.en) {
    // 直前と同じ英文は重複とみなして保存しない
    return;
  }

  session.entries.push({
    t: entry.videoTime,
    wall: entry.wallTime,
    en: entry.en,
    ja: entry.ja
  });

  await chrome.storage.local.set({ [LOGS_KEY]: logs });
}

// ログを取得する
async function getLogs() {
  const stored = await chrome.storage.local.get(LOGS_KEY);
  return stored[LOGS_KEY] || {};
}

// ログを削除する（videoId 省略時は全削除）。書き込みは直列化する
function clearLogs(videoId) {
  return enqueueWrite(() => doClearLogs(videoId));
}

async function doClearLogs(videoId) {
  if (!videoId) {
    await chrome.storage.local.set({ [LOGS_KEY]: {} });
    return;
  }
  const stored = await chrome.storage.local.get(LOGS_KEY);
  const logs = stored[LOGS_KEY] || {};
  delete logs[videoId];
  await chrome.storage.local.set({ [LOGS_KEY]: logs });
}

// 設定を取得する（デフォルト値とマージ）
async function getSettings() {
  const stored = await chrome.storage.local.get(SETTINGS_KEY);
  return Object.assign({}, DEFAULT_SETTINGS, stored[SETTINGS_KEY] || {});
}

// 設定を保存する（既存設定とマージ）。書き込みは直列化する
function setSettings(settings) {
  return enqueueWrite(() => doSetSettings(settings));
}

async function doSetSettings(settings) {
  const current = await getSettings();
  const merged = Object.assign({}, current, settings || {});
  await chrome.storage.local.set({ [SETTINGS_KEY]: merged });
}

// メッセージハンドラ本体
async function handleMessage(message) {
  switch (message.type) {
    case 'YTRT_TRANSLATE': {
      const ja = await translateText(message.text);
      return { ok: true, ja };
    }
    case 'YTRT_LOG_ADD': {
      await addLogEntry(message.entry);
      return { ok: true };
    }
    case 'YTRT_LOG_GET': {
      const logs = await getLogs();
      return { ok: true, logs };
    }
    case 'YTRT_LOG_CLEAR': {
      await clearLogs(message.videoId);
      return { ok: true };
    }
    case 'YTRT_SETTINGS_GET': {
      const settings = await getSettings();
      return { ok: true, settings };
    }
    case 'YTRT_SETTINGS_SET': {
      await setSettings(message.settings);
      return { ok: true };
    }
    default:
      return { ok: false, error: '未対応のメッセージ type: ' + message.type };
  }
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  handleMessage(message)
    .then(sendResponse)
    .catch((e) => {
      // 例外は握りつぶさず error として返す
      sendResponse({ ok: false, error: String(e) });
    });
  // async 応答のため sendResponse を保持する
  return true;
});
