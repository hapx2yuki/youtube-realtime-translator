// page-bridge.js（MAIN world で実行される）
// YouTube プレイヤーの内部 API（#movie_player の getOption/setOption）は
// ページ側の世界にしか存在しないため、このスクリプトだけ world: "MAIN" で注入し、
// content script からの依頼（CustomEvent）を受けて英語字幕トラックを自動選択する。
(function () {
  'use strict';

  // 英語字幕トラックを ON にする。結果オブジェクトを返す。
  function ensureEnglishCaptions() {
    var player = document.getElementById('movie_player');
    if (!player || typeof player.getOption !== 'function') {
      return { ok: false, reason: 'player-not-ready' };
    }
    try {
      // 字幕モジュールを読み込む（CC を ON にするのと同等）
      if (typeof player.loadModule === 'function') {
        player.loadModule('captions');
      }
      var tracks = player.getOption('captions', 'tracklist') || [];
      if (!tracks.length) {
        return { ok: false, reason: 'no-tracks' };
      }
      // 'en', 'en-US', 'en-GB' などを英語トラックとみなす（自動生成 'a.en' も languageCode は 'en'）
      var en = null;
      for (var i = 0; i < tracks.length; i++) {
        var code = String(tracks[i].languageCode || '').toLowerCase();
        if (code === 'en' || code.indexOf('en-') === 0) {
          en = tracks[i];
          break;
        }
      }
      if (!en) {
        return { ok: false, reason: 'no-english-track' };
      }
      player.setOption('captions', 'track', en);
      return { ok: true, track: en.languageCode };
    } catch (e) {
      return { ok: false, reason: String(e) };
    }
  }

  document.addEventListener('ytrt-ensure-en-captions', function () {
    var result = ensureEnglishCaptions();
    document.dispatchEvent(new CustomEvent('ytrt-captions-status', { detail: result }));
  });
})();
