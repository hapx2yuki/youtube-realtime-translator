// overlay.js
// 翻訳済み字幕を YouTube プレイヤー上に重ねて表示するオーバーレイ。
// window.YTRT.overlay = { show(ja, en), hide(), setEnabled(bool), applySettings(settings) }

(function () {
  'use strict';

  window.YTRT = window.YTRT || {};

  // ---- 内部状態 ----------------------------------------------------------
  var enabled = true;          // setEnabled(false) で show を無視する
  var fontSize = 20;           // 設定の fontSize（px）
  var showOriginal = true;     // 原文（英語）行を表示するか
  var currentEn = '';          // 表示中字幕の原文テキスト（showOriginal 切替の即時反映用に保持）
  var hideTimer = null;        // 自動消去タイマー
  var attachTimer = null;      // #movie_player 出現待ちタイマー
  var HIDE_AFTER_MS = 7000;    // show 更新が無ければ 7 秒でフェードアウト

  // ---- DOM 要素 ----------------------------------------------------------
  var container = null; // 字幕全体のコンテナ
  var jaEl = null;      // 日本語字幕
  var enEl = null;      // 原文（英語）

  // 字幕用 DOM を生成する（初回のみ）
  function ensureElements() {
    if (container) return;

    container = document.createElement('div');
    container.className = 'ytrt-overlay';

    jaEl = document.createElement('div');
    jaEl.className = 'ytrt-subtitle-ja';

    enEl = document.createElement('div');
    enEl.className = 'ytrt-subtitle-en';

    container.appendChild(jaEl);
    container.appendChild(enEl);

    applyFontSize();
    attach();
  }

  // フォントサイズを反映する（JS からは font-size の style 設定のみ）
  function applyFontSize() {
    if (!jaEl || !enEl) return;
    jaEl.style.fontSize = fontSize + 'px';
    enEl.style.fontSize = Math.round(fontSize * 0.7) + 'px';
  }

  // #movie_player に append する。無ければ body にフォールバックし、
  // 出現を待って付け替える（フルスクリーンでも表示されるように）。
  function attach() {
    if (!container) return;

    var player = document.getElementById('movie_player');
    if (player) {
      if (container.parentNode !== player) {
        player.appendChild(container);
      }
      if (attachTimer) {
        clearInterval(attachTimer);
        attachTimer = null;
      }
      return;
    }

    // フォールバック: body に置き、#movie_player の出現を監視
    if (container.parentNode !== document.body) {
      document.body.appendChild(container);
    }
    if (!attachTimer) {
      attachTimer = setInterval(function () {
        var p = document.getElementById('movie_player');
        if (p) {
          p.appendChild(container);
          clearInterval(attachTimer);
          attachTimer = null;
        }
      }, 1000);
    }
  }

  // 原文行の表示/非表示を現在の showOriginal 設定と保持テキストから反映する
  function updateEnVisibility() {
    if (!enEl) return;
    if (showOriginal && currentEn) {
      enEl.textContent = currentEn;
      enEl.classList.remove('ytrt-hidden');
    } else {
      enEl.textContent = '';
      enEl.classList.add('ytrt-hidden');
    }
  }

  // 自動消去タイマーをリセットする
  function resetHideTimer() {
    if (hideTimer) {
      clearTimeout(hideTimer);
    }
    hideTimer = setTimeout(function () {
      hide();
    }, HIDE_AFTER_MS);
  }

  // ---- 公開 API ----------------------------------------------------------

  // 字幕を表示する。en は null 可（null なら原文行を隠す）。
  // 原文テキストは保持し、showOriginal の切替時に即時反映できるようにする。
  function show(ja, en) {
    if (!enabled) return;

    ensureElements();
    attach(); // ナビゲーションでプレイヤーが作り直された場合に備える

    jaEl.textContent = ja || '';

    currentEn = en ? String(en) : '';
    updateEnVisibility();

    container.classList.add('ytrt-visible');
    container.classList.remove('ytrt-fading');

    resetHideTimer();
  }

  // 字幕をフェードアウトして隠す
  function hide() {
    if (hideTimer) {
      clearTimeout(hideTimer);
      hideTimer = null;
    }
    if (!container) return;

    container.classList.add('ytrt-fading');
    container.classList.remove('ytrt-visible');
  }

  // 有効/無効の切り替え。false で即 hide し、以後 show を無視する
  function setEnabled(value) {
    enabled = !!value;
    if (!enabled) {
      hide();
    }
  }

  // 設定を反映する（fontSize / showOriginal を使用）
  function applySettings(settings) {
    if (!settings) return;
    if (typeof settings.fontSize === 'number' && settings.fontSize > 0) {
      fontSize = settings.fontSize;
      applyFontSize();
    }
    if (typeof settings.showOriginal === 'boolean') {
      showOriginal = settings.showOriginal;
      // 表示中の字幕の原文行にも即時反映する
      updateEnVisibility();
    }
  }

  window.YTRT.overlay = {
    show: show,
    hide: hide,
    setEnabled: setEnabled,
    applySettings: applySettings
  };
})();
