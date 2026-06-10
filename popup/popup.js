// ポップアップ: 設定の編集と議事録ログの表示・保存・削除
(function () {
  'use strict';

  const enabledToggle = document.getElementById('enabled-toggle');
  const showOriginalToggle = document.getElementById('show-original-toggle');
  const fontSizeInput = document.getElementById('font-size-input');
  const fontSizeValue = document.getElementById('font-size-value');
  const logList = document.getElementById('log-list');
  const clearAllBtn = document.getElementById('clear-all-btn');

  // スライダーの値ラベルと塗りつぶし位置を現在値に同期する
  function updateSliderUI() {
    const v = parseInt(fontSizeInput.value, 10) || 20;
    fontSizeValue.textContent = v + ' px';
    const min = parseInt(fontSizeInput.min, 10);
    const max = parseInt(fontSizeInput.max, 10);
    const percent = ((v - min) / (max - min)) * 100;
    fontSizeInput.style.setProperty('--fill', percent + '%');
  }

  // sendMessage の Promise ラッパー
  function sendMessage(message) {
    return new Promise((resolve) => {
      chrome.runtime.sendMessage(message, (response) => {
        if (chrome.runtime.lastError) {
          console.warn('[YTRT] メッセージ送信に失敗:', chrome.runtime.lastError.message);
          resolve(null);
          return;
        }
        resolve(response);
      });
    });
  }

  // ---- 設定 ----

  async function loadSettings() {
    const res = await sendMessage({ type: 'YTRT_SETTINGS_GET' });
    const settings = (res && res.ok && res.settings) || { enabled: true, showOriginal: true, fontSize: 20 };
    enabledToggle.checked = !!settings.enabled;
    showOriginalToggle.checked = !!settings.showOriginal;
    fontSizeInput.value = settings.fontSize;
    updateSliderUI();
  }

  function saveSettings() {
    let fontSize = parseInt(fontSizeInput.value, 10);
    if (isNaN(fontSize)) fontSize = 20;
    fontSize = Math.min(48, Math.max(12, fontSize));
    fontSizeInput.value = fontSize;
    const settings = {
      enabled: enabledToggle.checked,
      showOriginal: showOriginalToggle.checked,
      fontSize
    };
    sendMessage({ type: 'YTRT_SETTINGS_SET', settings });
  }

  enabledToggle.addEventListener('change', saveSettings);
  showOriginalToggle.addEventListener('change', saveSettings);
  fontSizeInput.addEventListener('input', updateSliderUI);
  fontSizeInput.addEventListener('change', saveSettings);

  // ---- 議事録ログ ----

  // videoTime（秒）を mm:ss（1 時間超は h:mm:ss）に変換
  function formatTime(sec) {
    const total = Math.max(0, Math.floor(Number(sec) || 0));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    const pad = (n) => String(n).padStart(2, '0');
    if (h > 0) return h + ':' + pad(m) + ':' + pad(s);
    return pad(m) + ':' + pad(s);
  }

  // startedAt（ISO 文字列）を日本語の日時表示に変換
  function formatDateTime(iso) {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return iso || '';
    return d.toLocaleString('ja-JP');
  }

  // 議事録 Markdown を生成
  function buildMarkdown(session) {
    const lines = [];
    lines.push('# 議事録: ' + (session.videoTitle || '(タイトル不明)'));
    lines.push('');
    lines.push('- 動画 URL: ' + (session.url || ''));
    lines.push('- 記録開始日時: ' + formatDateTime(session.startedAt));
    lines.push('- 字幕数: ' + (session.entries ? session.entries.length : 0));
    lines.push('');
    (session.entries || []).forEach((entry) => {
      lines.push('- **[' + formatTime(entry.t) + ']** ' + entry.en);
      lines.push('  - 🇯🇵 ' + entry.ja);
    });
    lines.push('');
    return lines.join('\n');
  }

  // Markdown ファイルとしてダウンロード
  function downloadMarkdown(videoId, session) {
    const markdown = buildMarkdown(session);
    const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'gijiroku_' + videoId + '.md';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  // ログ一覧を描画
  async function renderLogs() {
    const res = await sendMessage({ type: 'YTRT_LOG_GET' });
    const logs = (res && res.ok && res.logs) || {};
    const videoIds = Object.keys(logs);

    logList.textContent = '';

    if (videoIds.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty-message';
      empty.textContent = 'まだ議事録がありません。YouTube で英語の動画を再生すると自動で記録されます。';
      logList.appendChild(empty);
      clearAllBtn.disabled = true;
      return;
    }
    clearAllBtn.disabled = false;

    // 記録開始日時の新しい順に並べる
    videoIds.sort((a, b) => {
      const ta = new Date(logs[a].startedAt || 0).getTime();
      const tb = new Date(logs[b].startedAt || 0).getTime();
      return tb - ta;
    });

    videoIds.forEach((videoId) => {
      const session = logs[videoId];

      const item = document.createElement('div');
      item.className = 'log-item';

      const title = document.createElement('div');
      title.className = 'log-title';
      title.textContent = session.videoTitle || '(タイトル不明)';
      item.appendChild(title);

      const meta = document.createElement('div');
      meta.className = 'log-meta';
      const count = session.entries ? session.entries.length : 0;
      meta.textContent = count + ' 件 / ' + formatDateTime(session.startedAt);
      item.appendChild(meta);

      const actions = document.createElement('div');
      actions.className = 'log-actions';

      const saveBtn = document.createElement('button');
      saveBtn.className = 'btn-tonal';
      saveBtn.textContent = 'Markdown 保存';
      saveBtn.addEventListener('click', () => {
        downloadMarkdown(videoId, session);
      });
      actions.appendChild(saveBtn);

      const deleteBtn = document.createElement('button');
      deleteBtn.className = 'text-btn danger';
      deleteBtn.textContent = '削除';
      deleteBtn.addEventListener('click', async () => {
        await sendMessage({ type: 'YTRT_LOG_CLEAR', videoId });
        renderLogs();
      });
      actions.appendChild(deleteBtn);

      item.appendChild(actions);
      logList.appendChild(item);
    });
  }

  clearAllBtn.addEventListener('click', async () => {
    if (!confirm('すべての議事録ログを削除しますか？')) return;
    await sendMessage({ type: 'YTRT_LOG_CLEAR' });
    renderLogs();
  });

  // 初期化
  loadSettings();
  renderLogs();
})();
