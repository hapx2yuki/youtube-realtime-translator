// ログ送信モジュール
// 確定字幕のエントリを background へ送り、chrome.storage.local に蓄積してもらう薄いラッパー。
(function () {
  'use strict';

  window.YTRT = window.YTRT || {};

  window.YTRT.logger = {
    /**
     * ログエントリを background へ送信する。
     * @param {{videoId:string, videoTitle:string, url:string, videoTime:number, wallTime:string, en:string, ja:string}} entry
     */
    add(entry) {
      try {
        chrome.runtime.sendMessage({ type: 'YTRT_LOG_ADD', entry }, () => {
          // 拡張のコンテキスト無効化等で失敗しても動画再生は妨げない
          if (chrome.runtime.lastError) {
            console.warn('[YTRT] ログ送信に失敗しました:', chrome.runtime.lastError.message);
          }
        });
      } catch (e) {
        console.warn('[YTRT] ログ送信に失敗しました:', e);
      }
    }
  };
})();
