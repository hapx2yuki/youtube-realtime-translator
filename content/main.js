// main.js
// 全体の配線: 設定の取得・反映、字幕キャプチャと翻訳・オーバーレイ・ログの接続。

(function () {
  'use strict';

  window.YTRT = window.YTRT || {};

  // 現在の設定（デフォルト値）
  var settings = { enabled: true, showOriginal: true, fontSize: 20 };

  // 表示順制御用のシーケンス番号。
  // 翻訳の到着順が前後しうるため、「最後に確定した字幕の翻訳」だけを表示する。
  var captionSeq = 0;     // 確定字幕ごとに増える
  var displayedSeq = 0;   // 現在表示中の字幕のシーケンス番号

  var started = false; // capture.start 済みかどうか

  // watch ページかどうか
  function isWatchPage() {
    return location.pathname === '/watch';
  }

  // ---- 英語字幕トラックの自動選択 ----
  // プレイヤー内部 API は MAIN world（page-bridge.js）にしか無いため、
  // CustomEvent で依頼し、結果が返るかリトライ上限までポーリングする。
  var captionsEnsured = false;
  var ensureTimer = null;

  document.addEventListener('ytrt-captions-status', function (e) {
    var detail = e && e.detail;
    // 成功、または英語トラックが存在しない（リトライしても無駄）なら打ち切る
    if (detail && (detail.ok || detail.reason === 'no-english-track')) {
      captionsEnsured = true;
      if (ensureTimer) {
        clearInterval(ensureTimer);
        ensureTimer = null;
      }
      if (!detail.ok) {
        console.warn('[YTRT] この動画に英語字幕トラックがありません:', detail.reason);
      }
    }
  });

  function ensureEnglishCaptions() {
    if (!settings.enabled) return;
    captionsEnsured = false;
    if (ensureTimer) clearInterval(ensureTimer);
    var tries = 0;
    var request = function () {
      tries += 1;
      if (captionsEnsured || tries > 15) {
        clearInterval(ensureTimer);
        ensureTimer = null;
        return;
      }
      document.dispatchEvent(new CustomEvent('ytrt-ensure-en-captions'));
    };
    request();
    ensureTimer = setInterval(request, 2000);
  }

  // 確定字幕 1 件を処理する
  async function handleCaption(en, t) {
    if (!settings.enabled) return; // 無効時は何もしない

    // 表示中の字幕トラックが日本語などの場合（かな・漢字を含む）は、
    // 翻訳不要かつ誤訳のもとなのでスキップする
    if (/[぀-ヿ一-鿿]/.test(en)) return;

    var seq = ++captionSeq;

    var ja = await window.YTRT.translate(en); // 失敗時は英文がそのまま返る

    // 古い翻訳が後から届いた場合は表示を上書きしない
    if (seq >= displayedSeq) {
      displayedSeq = seq;
      if (settings.enabled) {
        // 原文行の表示/非表示は overlay 側の showOriginal 設定で制御する
        // （overlay.applySettings 経由で切替が表示中の字幕にも即時反映される）
        window.YTRT.overlay.show(ja, en);
      }
    }

    // ログは表示順に関係なく全件記録する
    var info = window.YTRT.capture.getVideoInfo();
    window.YTRT.logger.add({
      videoId: info.videoId,
      videoTitle: info.videoTitle,
      url: info.url,
      videoTime: t,
      wallTime: new Date().toISOString(),
      en: en,
      ja: ja
    });
  }

  // キャプチャを開始する（watch ページのみ・多重開始しない）
  function startCapture() {
    if (started || !isWatchPage()) return;
    started = true;
    captionSeq = 0;
    displayedSeq = 0;
    window.YTRT.capture.start(function (en, t) {
      handleCaption(en, t);
    });
    ensureEnglishCaptions();
  }

  // 設定をオーバーレイへ反映する
  function applySettings() {
    window.YTRT.overlay.applySettings(settings);
    window.YTRT.overlay.setEnabled(settings.enabled);
    if (!settings.enabled) {
      window.YTRT.overlay.hide();
    }
  }

  // 起動時: 設定を取得して反映
  chrome.runtime.sendMessage({ type: 'YTRT_SETTINGS_GET' }, function (res) {
    if (chrome.runtime.lastError) return;
    if (res && res.ok && res.settings) {
      settings = Object.assign({}, settings, res.settings);
    }
    applySettings();
    if (isWatchPage()) {
      startCapture();
    }
  });

  // 設定変更の即時反映
  chrome.storage.onChanged.addListener(function (changes, areaName) {
    if (areaName !== 'local' || !changes.ytrt_settings) return;
    var newSettings = changes.ytrt_settings.newValue;
    if (!newSettings) return;
    var wasEnabled = settings.enabled;
    settings = Object.assign({}, settings, newSettings);
    applySettings();
    // OFF → ON に切り替わったら英語トラックを選び直す
    if (!wasEnabled && settings.enabled && isWatchPage()) {
      ensureEnglishCaptions();
    }
  });

  // SPA 遷移: watch ページに入ったら開始する
  window.addEventListener('yt-navigate-finish', function () {
    if (isWatchPage()) {
      startCapture();
      // 動画が切り替わると字幕トラックもリセットされるため毎回選び直す
      ensureEnglishCaptions();
    } else {
      // watch 以外では表示を消しておく
      window.YTRT.overlay.hide();
    }
  });
})();
