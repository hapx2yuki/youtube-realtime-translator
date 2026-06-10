// 翻訳モジュール: window.YTRT.translate(text) を提供する。
// 第一候補は Chrome 内蔵 Translator API（Chrome 138+）、
// 使えない場合は background 経由（YTRT_TRANSLATE）にフォールバックする。
(function () {
  'use strict';

  window.YTRT = window.YTRT || {};

  // ---- 設定値 ----
  var CACHE_MAX = 500;      // LRU キャッシュ上限件数
  var TIMEOUT_MS = 5000;    // 翻訳タイムアウト（ms）

  // ---- LRU キャッシュ（Map は挿入順を保持するので LRU に流用できる）----
  var cache = new Map();

  // キャッシュキー用に英文を正規化する（空白圧縮・小文字化）
  function normalize(text) {
    return String(text).trim().replace(/\s+/g, ' ').toLowerCase();
  }

  function cacheGet(key) {
    if (!cache.has(key)) return undefined;
    var value = cache.get(key);
    // 触ったエントリを末尾へ移動（最近使用扱い）
    cache.delete(key);
    cache.set(key, value);
    return value;
  }

  function cacheSet(key, value) {
    if (cache.has(key)) cache.delete(key);
    cache.set(key, value);
    // 上限超過時は最も古いエントリ（先頭）を削除
    while (cache.size > CACHE_MAX) {
      cache.delete(cache.keys().next().value);
    }
  }

  // ---- Chrome 内蔵 Translator API ----
  var builtinDisabled = false;   // 一度失敗したら以後 fallback に固定
  var builtinInstance = null;    // 生成済みインスタンスのキャッシュ
  var builtinCreating = null;    // create 中の Promise（多重生成防止）

  // 内蔵 Translator のインスタンスを取得する。
  // 利用不可・準備中・失敗時は null を返す（throw しない）。
  async function getBuiltinTranslator() {
    if (builtinDisabled) return null;
    if (builtinInstance) return builtinInstance;
    try {
      if (!('Translator' in self)) {
        builtinDisabled = true;
        return null;
      }
      var availability = await Translator.availability({
        sourceLanguage: 'en',
        targetLanguage: 'ja'
      });
      if (availability === 'unavailable') {
        builtinDisabled = true;
        return null;
      }
      if (availability === 'available') {
        if (!builtinCreating) {
          builtinCreating = Translator.create({
            sourceLanguage: 'en',
            targetLanguage: 'ja'
          });
        }
        builtinInstance = await builtinCreating;
        return builtinInstance;
      }
      // 'downloadable' / 'downloading' の場合:
      // create はモデルのダウンロードを開始するが、完了まで時間がかかる。
      // バックグラウンドで create を進めつつ、当面は fallback を使う。
      if (!builtinCreating) {
        builtinCreating = Translator.create({
          sourceLanguage: 'en',
          targetLanguage: 'ja'
        });
        builtinCreating.then(function (instance) {
          builtinInstance = instance;
        }).catch(function () {
          // ダウンロード中の create は user activation 不足等で失敗しうるため、
          // fallback に固定せず、次回の呼び出しで再試行できるようにだけする
          builtinCreating = null;
        });
      }
      return null;
    } catch (e) {
      // availability / create での失敗は以後 fallback に固定
      builtinDisabled = true;
      builtinCreating = null;
      return null;
    }
  }

  // ---- fallback: background へ翻訳依頼 ----
  function translateViaBackground(text) {
    return new Promise(function (resolve, reject) {
      try {
        chrome.runtime.sendMessage({ type: 'YTRT_TRANSLATE', text: text }, function (res) {
          if (chrome.runtime.lastError) {
            reject(new Error(chrome.runtime.lastError.message));
            return;
          }
          if (res && res.ok && typeof res.ja === 'string') {
            resolve(res.ja);
          } else {
            reject(new Error((res && res.error) || '翻訳に失敗しました'));
          }
        });
      } catch (e) {
        reject(e);
      }
    });
  }

  // ---- タイムアウト付き Promise ----
  function withTimeout(promise, ms) {
    return new Promise(function (resolve, reject) {
      var timer = setTimeout(function () {
        reject(new Error('翻訳がタイムアウトしました'));
      }, ms);
      promise.then(
        function (v) { clearTimeout(timer); resolve(v); },
        function (e) { clearTimeout(timer); reject(e); }
      );
    });
  }

  // ---- 公開 API ----
  // YTRT.translate(text): Promise<string>
  // どの経路でも失敗・タイムアウト時は元の英文をそのまま resolve する（reject しない）。
  window.YTRT.translate = async function (text) {
    if (typeof text !== 'string' || text.trim() === '') {
      return text;
    }

    var key = normalize(text);
    var cached = cacheGet(key);
    if (cached !== undefined) {
      return cached;
    }

    try {
      var ja = await withTimeout(doTranslate(text), TIMEOUT_MS);
      if (typeof ja === 'string' && ja.trim() !== '') {
        cacheSet(key, ja);
        return ja;
      }
      return text;
    } catch (e) {
      // 失敗時は元の英文を返す（キャッシュには入れない）
      return text;
    }
  };

  // 実際の翻訳処理: 内蔵 API → fallback の順で試す
  async function doTranslate(text) {
    var translator = await getBuiltinTranslator();
    if (translator) {
      try {
        return await translator.translate(text);
      } catch (e) {
        // 内蔵 API での翻訳失敗時は以後 fallback に固定し、今回も fallback で続行
        builtinDisabled = true;
        builtinInstance = null;
        builtinCreating = null;
      }
    }
    return translateViaBackground(text);
  }
})();
