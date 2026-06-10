// caption-capture.js
// YouTube プレイヤーの字幕 DOM を監視し、確定した字幕行ごとにコールバックを呼ぶ。
// window.YTRT.capture = { start(onCaption), stop(), getVideoInfo() } を定義する。

(function () {
  'use strict';

  window.YTRT = window.YTRT || {};

  // ===== 定数 =====
  var STABLE_MS = 900;        // この時間テキストが変化しなければ確定とみなす
  var POLL_INTERVAL = 1000;   // 字幕コンテナ出現待ちポーリング間隔
  var CHECK_INTERVAL = 300;   // 安定判定のチェック間隔
  var SENT_HISTORY_MAX = 10;  // 再送防止用に保持する確定済みテキスト件数

  // ===== 内部状態 =====
  var callback = null;          // onCaption(enText, videoTimeSec)
  var observer = null;          // 字幕コンテナの MutationObserver
  var pollTimer = null;         // コンテナ出現待ちタイマー
  var checkTimer = null;        // 安定判定タイマー
  var running = false;

  // 行ごとの追跡情報:
  // key -> { text, lastChanged(タイムスタンプ), finalized, lastFinal(この行で前回確定したテキスト) }
  // lastFinal を行ごとに持つことで、複数行が交互に確定しても
  // プレフィックス差分の計算が他の行に汚染されないようにする。
  var lines = new Map();
  var lineSeq = 0; // 行キー採番用

  var sentHistory = [];   // 正規化済みの確定済みテキスト（直近 SENT_HISTORY_MAX 件）

  // ===== ヘルパー =====

  // 空白圧縮（生テキストの整形用）
  function squashSpaces(text) {
    return String(text || '').replace(/\s+/g, ' ').trim();
  }

  // 再送判定用の正規化（小文字化・空白圧縮）
  function normalize(text) {
    return squashSpaces(text).toLowerCase();
  }

  // 現在の動画再生位置（秒）を返す
  function getVideoTime() {
    var video = document.querySelector('video.html5-main-video');
    return video ? video.currentTime : 0;
  }

  // 字幕コンテナを取得
  function getContainer() {
    return document.querySelector('.ytp-caption-window-container');
  }

  // 現在表示中の字幕行テキストの配列を取得
  function getCurrentLineTexts() {
    var container = getContainer();
    if (!container) return [];
    var texts = [];
    // 字幕ウィンドウ内の各行（.caption-visual-line があれば行単位、無ければ segment 単位）
    var visualLines = container.querySelectorAll('.caption-visual-line');
    if (visualLines.length > 0) {
      visualLines.forEach(function (line) {
        var t = squashSpaces(line.textContent);
        if (t) texts.push(t);
      });
    } else {
      container.querySelectorAll('.ytp-caption-segment').forEach(function (seg) {
        var t = squashSpaces(seg.textContent);
        if (t) texts.push(t);
      });
    }
    return texts;
  }

  // ===== 確定処理 =====

  // 行の現在テキストを確定として処理し、必要なら onCaption を呼ぶ。
  // プレフィックス差分は「同じ行で前回確定したテキスト」（info.lastFinal）とだけ比較する。
  function finalizeLine(info) {
    var text = squashSpaces(info.text);
    if (!text) return;

    // プレフィックス重複: 同一行の前回確定テキストで始まる場合は差分のみ送る
    var prev = info.lastFinal || '';
    var sendText = text;
    if (prev && text !== prev &&
        text.toLowerCase().indexOf(prev.toLowerCase()) === 0) {
      sendText = squashSpaces(text.slice(prev.length));
      if (!sendText) {
        info.lastFinal = text;
        return; // 差分が空なら送らない
      }
    }
    info.lastFinal = text;

    // 再送防止: 正規化して直近の確定済みと一致するものは送らない
    var norm = normalize(sendText);
    if (!norm || sentHistory.indexOf(norm) !== -1) {
      return;
    }

    sentHistory.push(norm);
    if (sentHistory.length > SENT_HISTORY_MAX) {
      sentHistory.shift();
    }

    if (callback) {
      try {
        callback(sendText, getVideoTime());
      } catch (e) {
        // コールバック内の例外で監視が止まらないようにする
        console.error('[YTRT] onCaption コールバックでエラー:', e);
      }
    }
  }

  // ===== 行トラッキング =====

  // 現在の DOM の状態を取り込み、行の追跡情報を更新する
  function syncLines() {
    var now = Date.now();
    var currentTexts = getCurrentLineTexts();

    // 既存トラッキング行と現在の行を突き合わせる。
    // 自動生成字幕は同じ行が伸びていくので、同一行とみなすのは
    // 「完全一致」または「新テキストが既存テキストで始まる（伸長のみ）」場合に限定する。
    // 縮んだテキストを同一行扱いすると、無関係な短い新行が既存行に誤マッチして
    // 既存行の巻き戻し（確定漏れ・断片再送）が起きるため、縮みは新規行として扱う。
    var matchedKeys = new Set();
    var unmatchedTexts = [];

    currentTexts.forEach(function (text) {
      var matchedKey = null;
      lines.forEach(function (info, key) {
        if (matchedKey !== null || matchedKeys.has(key)) return;
        if (info.text === text ||
            text.toLowerCase().indexOf(info.text.toLowerCase()) === 0) {
          matchedKey = key;
        }
      });
      if (matchedKey !== null) {
        matchedKeys.add(matchedKey);
        var info = lines.get(matchedKey);
        if (info.text !== text) {
          // テキストが伸びた → 最終変化時刻を更新して確定状態を解除
          info.text = text;
          info.lastChanged = now;
          info.finalized = false;
        }
      } else {
        unmatchedTexts.push(text);
      }
    });

    // マッチしなかった現在行は新規行として登録（削除判定から除外するため matchedKeys にも入れる）
    unmatchedTexts.forEach(function (text) {
      lineSeq += 1;
      var key = 'line-' + lineSeq;
      lines.set(key, { text: text, lastChanged: now, finalized: false, lastFinal: '' });
      matchedKeys.add(key);
    });

    // DOM から消えた行（縮んで別行扱いになった旧行を含む）は確定して破棄
    var removedKeys = [];
    lines.forEach(function (info, key) {
      if (!matchedKeys.has(key)) {
        removedKeys.push(key);
      }
    });
    removedKeys.forEach(function (key) {
      var info = lines.get(key);
      lines.delete(key);
      if (!info.finalized) {
        finalizeLine(info);
      }
    });
  }

  // 一定時間変化していない行を確定する
  function checkStableLines() {
    var now = Date.now();
    lines.forEach(function (info) {
      if (!info.finalized && now - info.lastChanged >= STABLE_MS) {
        info.finalized = true;
        finalizeLine(info);
      }
    });
  }

  // ===== 監視のセットアップ =====

  function attachObserver() {
    var container = getContainer();
    if (!container) return false;

    if (observer) observer.disconnect();
    observer = new MutationObserver(function () {
      syncLines();
    });
    observer.observe(container, {
      childList: true,
      subtree: true,
      characterData: true
    });
    return true;
  }

  // コンテナがまだ無い場合はポーリングで出現を待つ
  function waitForContainer() {
    if (pollTimer) clearInterval(pollTimer);
    pollTimer = setInterval(function () {
      if (!running) {
        clearInterval(pollTimer);
        pollTimer = null;
        return;
      }
      if (attachObserver()) {
        clearInterval(pollTimer);
        pollTimer = null;
      }
    }, POLL_INTERVAL);
  }

  // 内部状態をリセット（動画遷移時など）
  function resetState() {
    lines.clear();
    sentHistory = [];
  }

  // SPA 遷移（動画切り替え）の検知
  function onNavigateFinish() {
    resetState();
    if (running) {
      // コンテナは作り直されることがあるので監視を張り直す
      if (!attachObserver()) {
        waitForContainer();
      }
    }
  }
  window.addEventListener('yt-navigate-finish', onNavigateFinish);

  // ===== 公開 API =====

  window.YTRT.capture = {
    // 監視を開始する。onCaption(enText, videoTimeSec) が確定字幕ごとに 1 回呼ばれる
    start: function (onCaption) {
      callback = onCaption;
      running = true;
      resetState();

      if (!attachObserver()) {
        waitForContainer();
      }

      if (checkTimer) clearInterval(checkTimer);
      checkTimer = setInterval(function () {
        syncLines();
        checkStableLines();
      }, CHECK_INTERVAL);
    },

    // 監視を停止する
    stop: function () {
      running = false;
      callback = null;
      if (observer) {
        observer.disconnect();
        observer = null;
      }
      if (pollTimer) {
        clearInterval(pollTimer);
        pollTimer = null;
      }
      if (checkTimer) {
        clearInterval(checkTimer);
        checkTimer = null;
      }
      resetState();
    },

    // 現在の動画情報を返す
    getVideoInfo: function () {
      var params = new URLSearchParams(location.search);
      return {
        videoId: params.get('v') || '',
        videoTitle: document.title.replace(/ - YouTube$/, ''),
        url: location.href
      };
    }
  };
})();
