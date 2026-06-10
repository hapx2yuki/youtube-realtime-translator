# YouTube リアルタイム日本語字幕

![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg) ![Manifest V3](https://img.shields.io/badge/Chrome-Manifest%20V3-orange.svg)

YouTube の英語動画をリアルタイムで日本語字幕として表示し、視聴した内容の全文を議事録（Markdown）としてエクスポートできる Chrome 拡張機能です。

英語のカンファレンス動画、技術解説、海外ニュースなどを、日本語字幕を追いながら視聴でき、見終わった後にはタイムスタンプ付きの記録として残せます。

| ライトモード | ダークモード |
| :---: | :---: |
| ![ポップアップ（ライト）](docs/popup-light.png) | ![ポップアップ（ダーク）](docs/popup-dark.png) |

## 仕組み

1. YouTube が表示する英語字幕（手動字幕・自動生成 CC の両方に対応）をページ上から読み取ります。
2. 読み取った英文を Chrome 内蔵の Translator API（Chrome 138 以降、オンデバイスで動作）で日本語に翻訳します。
3. 内蔵 Translator API が利用できない環境では、Google 翻訳のエンドポイント（translate.googleapis.com）へ自動的にフォールバックします。
4. 翻訳結果を動画プレイヤー上にオーバーレイ表示し、同時に `chrome.storage.local` へ議事録として蓄積します。

ビルド不要の vanilla JavaScript（Manifest V3）で構成されており、フォルダをそのまま読み込むだけで動作します。

## インストール手順

Chrome ウェブストアには公開していないため、「パッケージ化されていない拡張機能」として読み込みます。以下の一連の流れでインストールしてください。

### 1. リポジトリを入手する

```bash
git clone https://github.com/hapx2yuki/youtube-realtime-translator.git
```

git を使わない場合は、GitHub の **[Code] → [Download ZIP]** からダウンロードして任意の場所に展開してください（インストール後もフォルダは削除せずに残してください）。

### 2. Chrome のデベロッパーモードを有効にする

1. Chrome のアドレスバーに `chrome://extensions` と入力して拡張機能ページを開く
2. 右上にある **「デベロッパーモード」** のトグルを **ON** にする

### 3. 拡張機能を読み込む

1. デベロッパーモードを ON にすると現れる **「パッケージ化されていない拡張機能を読み込む」** をクリック
2. 手順 1 で入手した `youtube-realtime-translator` フォルダ（`manifest.json` が直下にあるフォルダ）を選択
3. 一覧に「YouTube リアルタイム日本語字幕」が表示され、トグルが ON になっていればインストール完了

### 4. 動作確認

1. **YouTube のタブを開いていた場合は再読み込み（⌘R / F5）する**（読み込み前から開いていたタブには適用されないため）
2. 英語の動画を再生すると、英語字幕トラックが自動で選択され、日本語字幕が表示されます

> **更新するとき**: `git pull` などでファイルを更新した後は、`chrome://extensions` の拡張機能カードにある **更新ボタン（↻）** を押し、YouTube のタブを再読み込みしてください。

## 使い方

1. YouTube で英語の動画を開きます。
2. 英語字幕トラックがある動画では、**拡張機能が自動で字幕（CC）を ON にし、英語トラックを選択します**。自動選択に失敗した場合は、プレイヤーの設定（歯車）→「字幕」から手動で「英語」を選んでください（「日本語」トラックが選ばれていると翻訳対象になりません）。
3. 英語字幕が流れ始めると、日本語字幕が動画上に自動で表示されます（設定により英語原文の併記も可能）。
4. ツールバーの拡張機能アイコンをクリックすると、ポップアップから次の操作ができます。
   - 翻訳表示の ON / OFF
   - 原文（英語）併記の切り替え
   - 字幕の文字サイズ変更
   - 蓄積された議事録の Markdown エクスポート、ログの削除

## 議事録の出力例

エクスポートされる Markdown のイメージです。

```markdown
# 議事録: How to Build AI Agents

- 動画 URL: https://www.youtube.com/watch?v=XXXXXXXXXXX
- 記録開始日時: 2026/06/10 10:00:00
- 字幕数: 3

- **[0:05]** Welcome everyone to today's session.
  - 🇯🇵 皆さん、本日のセッションへようこそ。
- **[0:12]** Today we're going to talk about AI agents.
  - 🇯🇵 今日は AI エージェントについてお話しします。
- **[0:21]** Let's start with the basic architecture.
  - 🇯🇵 まずは基本的なアーキテクチャから始めましょう。
```

ファイル名は `gijiroku_{動画ID}.md` で保存されます。

## プライバシーとデータの扱い

- 議事録ログと設定は、すべて**お使いの Chrome 内（`chrome.storage.local`）にのみ保存**されます。外部サーバーへの送信・収集は一切行いません。
- Chrome 内蔵 Translator API（Chrome 138+）が使える環境では、翻訳は**完全にオンデバイス**で行われ、字幕テキストが外部に送信されることはありません。
- 内蔵 API が使えない環境でのみ、フォールバックとして**字幕テキスト（英文）が Google 翻訳のエンドポイント（translate.googleapis.com）に送信**されます。これが望ましくない場合は、Chrome 138 以降でご利用ください。
- 上記以外のデータ（閲覧履歴、個人情報など）には一切アクセスしません。要求する権限は `storage` と `translate.googleapis.com` への接続のみです。

## 制限事項・免責

- 英語字幕（CC）が存在しない動画では利用できません。
- 自動生成字幕を使う場合、翻訳品質は YouTube の音声認識精度に依存します。
- Chrome 内蔵 Translator API を初めて使う際は、翻訳モデルのダウンロードに数十秒かかる場合があります。
- 広告の再生中は字幕の取得・表示が乱れる場合があります。
- フォールバック翻訳は Google の非公式エンドポイントを利用しているため、予告なく動作しなくなる可能性があります。
- YouTube の DOM 構造変更により動作しなくなる可能性があります。本拡張は YouTube / Google とは無関係の非公式ツールであり、無保証で提供されます。

## ファイル構成

```
youtube-realtime-translator/
├── manifest.json                 # 拡張機能の定義（Manifest V3）
├── icons/
│   ├── icon.svg                  # マスターアイコン（SVG）
│   └── icon16/32/48/128.png      # manifest 用に書き出した PNG
├── background/
│   └── service-worker.js         # 翻訳・ログ・設定のメッセージ処理（フォールバック翻訳を含む）
├── content/
│   ├── translator.js             # window.YTRT.translate（内蔵 Translator API → フォールバック）
│   ├── overlay.js                # window.YTRT.overlay（日本語字幕のオーバーレイ表示）
│   ├── logger.js                 # window.YTRT.logger（議事録エントリの記録）
│   ├── caption-capture.js        # window.YTRT.capture（YouTube 字幕の読み取り）
│   ├── page-bridge.js            # 英語字幕トラックの自動選択（MAIN world で実行）
│   ├── main.js                   # 全体の配線・設定変更の即時反映
│   └── overlay.css               # オーバーレイのスタイル
├── popup/
│   ├── popup.html                # 設定・エクスポート用ポップアップ
│   ├── popup.css
│   └── popup.js
├── docs/                         # README 用スクリーンショット
├── LICENSE
└── README.md
```

content script 同士は `window.YTRT` 名前空間で連携し、manifest の読み込み順で依存を解決しています（ES modules・バンドラ・npm 依存は使用していません）。

## ライセンス

[MIT License](LICENSE)
