<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/brand/hero-dark.svg">
    <img alt="Chandelier — light up Illustrator for AI agents" src="docs/assets/brand/hero-light.svg" width="100%">
  </picture>
</h1>

<p align="center">
  <a href="LICENSE"><img alt="MIT licence" src="https://img.shields.io/badge/licence-MIT-0F1B2D"></a>
  <a href="https://www.npmjs.com/package/chandelier-mcp"><img alt="npm" src="https://img.shields.io/npm/v/chandelier-mcp?color=0F1B2D"></a>
  <img alt="macOS and Windows" src="https://img.shields.io/badge/platform-macOS%20%7C%20Windows-0F1B2D">
  <img alt="Adobe Illustrator 2025+" src="https://img.shields.io/badge/Illustrator-2025%2B-0F1B2D">
  <img alt="MCP server" src="https://img.shields.io/badge/MCP-server-0F1B2D">
  <a href="https://glama.ai/mcp/servers/acidka/chandelier"><img alt="Chandelier MCP server on Glama" src="https://glama.ai/mcp/servers/acidka/chandelier/badges/score.svg"></a>
  <a href="https://mcpservers.org/servers/acidka/chandelier"><img alt="Listed on mcpservers.org" src="https://mcpservers.org/badge.svg"></a>
  <a href="https://ko-fi.com/acidka"><img alt="Support on Ko-fi" src="https://img.shields.io/badge/Ko--fi-support-FF5E5B?logo=kofi&logoColor=white"></a>
</p>

<p align="center">
  <a href="README.md">English</a> · <a href="README.uk.md">Українська</a> · <a href="README.zh-CN.md">简体中文</a> · <b>日本語</b> · <a href="README.ko.md">한국어</a> · <a href="README.es.md">Español</a> · <a href="README.pt-BR.md">Português</a> · <a href="README.de.md">Deutsch</a> · <a href="README.fr.md">Français</a>
</p>

<p align="center">
  <a href="#quick-start"><b>クイックスタート</b></a> ·
  <a href="#features"><b>機能</b></a> ·
  <a href="#what-you-can-ask"><b>頼めること</b></a> ·
  <a href="#tools"><b>ツール</b></a> ·
  <a href="#how-it-works"><b>仕組み</b></a> ·
  <a href="#status"><b>ステータス</b></a>
</p>

> 英語版 [README](README.md) の翻訳です。内容が異なる場合は英語版が正です。プロジェクトのドキュメントは英語です。

**Chandelier** は、AI エージェント（Claude Code、Claude Desktop、Cursor などの MCP クライアント）が
**Adobe Illustrator** で作業できるようにする [MCP](https://modelcontextprotocol.io) サーバーです。印刷入稿できる
ドキュメントを作り、編集し、結果を見て、書き出します。Illustrator との**常時接続を 1 本**保つので、1 回の呼び出しは
**約 330 ms ではなく約 5 ms**、1 ページ全体を **1 回の呼び出し**で組めます。`scene` は画像を 1 回の呼び出しで編集可能な
ベクター図形（インク、領域、なめらかな共有エッジ、葉や茎はきれいな図形として）に変換します。0.8 の新機能：JPEG
イラストのトレースがよりきれいになり、PerfectVector 自身のベンチマークでそれに迫る結果です（ピクセル一致 98.81 % 対
99.13 %、アンカーポイントはより少なく）。選択中のものについてエージェントとチャットできる、実験的な
[Illustrator 内パネル](#chandelier-panel-experimental)もあります。

> *Chandelier* はウクライナ語で *люстра*（シャンデリア）。ウクライナのデザイナーは Illustrator を「люстра」と呼び
> ます。Illustrator の上に吊るされ、AI エージェントのために明かりを灯すプロジェクトです。

<p align="center">
  <img alt="デモ：Claude が Chandelier 経由で Illustrator に 12 ページの 2027 年壁掛けカレンダーを作成し、確認してタイトルの色を直し、PDF/X-4 を書き出す" src="docs/assets/readme/demo-calendar.gif" width="100%">
</p>

<a id="why"></a>
## なぜ Chandelier か

これまでエージェントで Illustrator を動かすには二択でした。ExtendScript ファイルを書く（速いが結果が見えず面倒）か、
MCP サーバーのツールを 1 つずつ呼ぶ（便利だが遅い呼び出しが数百回）。Chandelier はその両方です。型付きツール、
バッチ、完全なスクリプト実行を 1 本の高速な接続で提供し、実際の印刷案件に必要な機能も備えています。

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/readme/speed-dark.svg">
  <img alt="Bar charts: overhead per call 150 ms (ExtendScript files), 330 ms (ie3 MCP), 5 ms (Chandelier); design from an image 2.5, 5.0 and 1.2 min; 12-page calendar 2.7, 21.4 and 2.0 min" src="docs/assets/readme/speed-light.svg" width="100%">
</picture>

新しい Claude エージェントで同じ作業を測定（2026-11-22、Illustrator 29.1、Apple M1）：

| 作業 | ExtendScript ファイル | [ie3 MCP](https://github.com/ie3jp/illustrator-mcp-server) | **Chandelier** |
|-----|-------------------:|-----------------------:|---------------:|
| **画像からデザインを再現** — 時間 | 2.5 分 | 5.0 分 | **1.2 分** |
| ツール呼び出し · 入力トークン | 16 · 0.81 M | 103 · 3.21 M | **11 · 0.42 M** |
| **スクリーンショットから 12 ページのカレンダー** — 時間 | 2.7 分 | 21.4 分 | **2.0 分** |
| ツール呼び出し · 入力トークン | 17 · 0.94 M | 365 · 13.3 M | **17 · 0.78 M** |
| **1 回あたりのオーバーヘッド** | 約 150 ms | 約 330 ms | **約 5 ms** |

Chandelier のファイルはすべて品質チェックリストで 10 点中 9〜10 点。グローバルスウォッチ、段落スタイル、正しい
裁ち落としを備えています。方法、全実行結果、注意点：[ベンチマーク](docs/research/benchmarks.md)。

<a id="quick-start"></a>
## クイックスタート

**必要なもの：** macOS または Windows 11、起動中の Adobe Illustrator 2025 以降（macOS の 29.1、Windows 11 ARM64 の
2027 / 31.0 で確認）、Claude Code と `npx` を使う場合は Node.js 22.15 以降。

**Claude Code — プラグイン（推奨）：** MCP サーバー、Illustrator スキル、`/ai-preview` と `/ai-preflight` コマンド。

```
/plugin install chandelier --marketplace acidka/chandelier
```

Claude Code 2.1.275 より古い場合：`/plugin marketplace add acidka/chandelier` のあと `/plugin install chandelier@chandelier`。

**Claude Desktop：** [リリース](https://github.com/acidka/chandelier/releases)から `chandelier-<version>.mcpb` を
ダウンロードして開きます（または **Settings → Extensions → Install extension**）。依存関係は同梱され、Claude Desktop
内蔵の Node で動きます。

**任意の MCP クライアント — サーバーのみ：**

```sh
claude mcp add chandelier -- npx -y chandelier-mcp            # Claude Code, macOS
claude mcp add chandelier -- cmd /c npx -y chandelier-mcp     # Claude Code, Windows
```

```json
{ "mcpServers": { "chandelier": { "command": "npx", "args": ["-y", "chandelier-mcp"] } } }
```

Windows では `"command": "cmd", "args": ["/c", "npx", "-y", "chandelier-mcp"]` を使ってください（Windows には
`npx.cmd` しかありません）。プラグインと Claude Desktop 用バンドルは自動で対応します。

**Codex、Cursor などのエージェント：** サーバー単体でも Illustrator スキルが付属し、エージェントは
`status {guide: "main"}` またはリソース `chandelier://skill/<name>` で読めます。Codex の例：
`codex mcp add chandelier -- npx -y chandelier-mcp`。エージェントにスキルを自動で読み込ませるには
`npx chandelier-mcp install-skill` でスキルフォルダーにコピーします（Codex は自動検出、他は `--dir <フォルダー>`）。

公式 [MCP Registry](https://registry.modelcontextprotocol.io/v0.1/servers?search=io.github.acidka/chandelier) にも
`io.github.acidka/chandelier` として登録されています。

あとはエージェントに頼むだけです（[頼めること](#what-you-can-ask)を参照）。macOS の権限、Node のバージョン、
ツール一覧の縮小、デバッグログ、ソースからのビルド：[Setup notes](README.md#quick-start)（英語）。

<a id="features"></a>
## 機能

- **速い。** 常駐するブリッジプロセスと、Illustrator に一度だけ読み込むヘルパーランタイム。各呼び出しはコマンドと
  引数だけを送ります。`batch` は 1 往復で最大 1 000 ステップを実行します。
- **短い制作ループ。** ドキュメント作成、スウォッチとスタイルを 1 バッチ、内容を 1 バッチ、確認 1 回
  （`preview {reference, preflight: true}`）、仕上げ 1 回（`documents save {export: [...]}`）。1 ページあたり
  Illustrator の呼び出しは約 8 回。
- **ツールで足りないときも全機能。** `run_script` はヘルパーライブラリ（`AIA.text`、`AIA.swatch`、
  `AIA.at(artboard, …)` …）付きで ExtendScript を実行。引数付きで再実行できる `.jsx` ビルダーと既製レシピ
  （カレンダーの月、ラベルシート、名刺、スタイルガイド、カラーチップ、読み取れる EAN-13 / QR コード）も。
- **自分の仕事を見る。** `preview` はアートボード、オブジェクト、範囲の画像を返します。参照画像を渡すと、内容の
  ずれや拡大縮小の量を報告し、差分（移動量、欠落、余分、変更）を該当オブジェクトとともに一覧にします。画像や PDF
  ファイル自体も確認でき（サイズ、座標グリッド付きの拡大、色のサンプル）、エージェントが Python の画像ライブラリを
  入れる必要はありません。
- **画像をベクターに。** `scene` は画像（またはその一部）を読み、インクと領域を見つけ、共有エッジを一度だけ
  フィットさせ、グローバルスウォッチ付きの編集可能な図形を 1 回の取り消し単位で作ります。編集（結合、色変更、削除、
  テキスト、グラデーション）と、結果を画像と比べる `refine` も。
  [PerfectVector の公開トレースベンチマーク](docs/research/benchmarks.md#2k-scene-on-perfectvectors-tracer-benchmark--2026-11-28)
  （8 画像、2026-12-02）で 0.8 は 7 399 アンカー、ピクセル一致 98.81 %（0.6 は 19 118、96.82 %、PerfectVector は
  7 751、99.13 %）。有機的なイラスト向け。レイアウトや文字は引き続き計測して組みます。
- **印刷入稿対応。** 正しい裁ち落とし付きの CMYK ドキュメント、グローバルなプロセスカラーと特色のスウォッチ、段落・
  文字スタイル、正確なトリムボックス・裁ち落としボックスと出力インテント（FOGRA39、GRACoL…）付きの PDF/X-4 書き出し、
  自動トラッピング（Illustrator のトラップ）とスミのオーバープリント、カラー変換。`preflight` は重要な点（CMYK 内の RGB、欠落フォント、あふれテキスト、極細線、低解像度
  画像、白のオーバープリント、ノックアウトするスミ、トラップのない境界、総インキ量、抜き型と後加工版、小さな白抜き文字、安全領域と折り、印刷されない網点…）を確認し、ブランドルールもチェックできます。
- **印刷物を正しくセットアップ。** 34 種類の製品の仕様——名刺、ポストカード、チラシ、レターヘッド、冊子、三つ折り・
  二つ折り、ポスター、ロールアップバナー、横断幕、カレンダー、ステッカー、ステッカーシート、ロールラベル、ドアハンガー、テーブルテント、無線綴じの表紙：仕上がり
  サイズ、裁ち落とし、セーフエリア、ppi、折り線、ページ数——そして 1 回の呼び出しで設定：名前付きアートボード、
  印刷されないガイド（セーフエリア、折り線、背、リング製本の余白、ハトメ、隠れる下部）と `CutContour` のカットライン、
  必要ならアートの輪郭に沿って。
- **量産。** `data_merge` は CSV や JSON からテンプレートを埋め（任意のテキスト内の `{{name}}`、写真や色の差し替え、
  任意パーツ）、1 行 1 アートボード、面付けシート、1 行 1 PDF/PNG に出力。`batch {files}` はフォルダー全体に同じ手順を
  実行。`swatches {recolor}` はすべての色をブランドパレット（`.ase` も可）に合わせます。
- **効果ほか。** 編集可能なライブ効果（ドロップシャドウ、光彩、角丸、ぼかし…）、シンボル、画像トレース。
- **安全な設計。** 頼まれない限り Illustrator を起動せず、自分が作っていない・変更を頼まれていないドキュメントには
  触れず、失敗した呼び出しが作ったものは片付け、Illustrator の一時的なエラーは再試行し、クラッシュやタイムアウトを
  わかりやすく説明します。
- **あなたのそばで** *（実験的、0.5）*。[Chandelier パネル](#chandelier-panel-experimental)は Illustrator 内の
  チャットです。何かを選んで「これを赤に」と書けば、エージェントはそれだけを変えます。
- **エージェントに優しい。** 簡潔な応答、サーバー指示で一度だけ送る規約、次にすべきことを伝えるエラー、そして
  2 つの既製プロンプト：`recreate_design` と `print_export`。

<a id="what-you-can-ask"></a>
## 頼めること

> `poster.png` のポスターを、裁ち落とし 3 mm の編集可能な CMYK A3 ドキュメントとして、グローバルスウォッチと
> 段落スタイルを使って再現し、PDF/X-4 で書き出して。

> 16 ページの A5 冊子と、ロゴ入りの丸型ダイカットステッカーを、印刷所に出せる状態でセットアップして。

> 2027 年の壁掛けカレンダーを作って：A4 横 12 ページ、月曜始まり、ISO 週番号、週末は赤。

> 開いているドキュメントをプリフライトして、エラーをすべて直し、何を変えたか教えて。

> ブランドカラーをすべて `cmyk(100, 60, 0, 10)` に変えて、全アートボードの PNG プレビューを書き出して。

> `attendees.csv` の各行に修了証を作り、1 人 1 つ、名前を付けた PDF で書き出して。

> `~/jobs/spring` の `.ai` をすべて開き、色を `brand.ase` のスウォッチに合わせて、コピーを `~/jobs/out` に保存して。

<a id="tools"></a>
## ツール

36 ツール（パネル使用時は `events` を加えて 37）。ドキュメントを変更するツールはすべて `batch` のステップにもできます。

| グループ | ツール |
|-------|-------|
| セッションとドキュメント | `status` · `configure` · `documents` · `document_info` · `history` |
| 調べる | `find_items` · `get_items` · `get_tree` · `selection` · `fonts` |
| 作る | `create_text` · `create_shape` · `create_path` · `place` · `scene`（画像 → ベクター図形） |
| 編集 | `edit_text` · `modify_items` · `transform_items` · `duplicate_items` · `arrange_items` · `align_items` · `path_ops` · `delete_items` |
| 構造、色、効果 | `layers` · `artboards` · `swatches` · `styles` · `effects` |
| ビルド | `batch`（複数ファイルにも）· `run_script` · `data_merge` · `menu_command` · `symbols` |
| 見る、確認、出力 | `preview` · `preflight` · `export` |
| パネルモードのみ | `events` — [パネル](#chandelier-panel-experimental)で選んだものと書いたこと。返答はパネルに |

すべてのツールの座標：`[x, y, w, h]`、アートボード左上が原点、y は下向き、単位はセッション単位（pt、mm、in、px）。
全カタログ：[plan § 6](docs/plan.md#6-tool-catalogue)、エージェント向けの使い方：[agent guide](docs/agent-guide.md)。

<a id="chandelier-panel-experimental"></a>
## Chandelier パネル（実験的）

Illustrator 内のパネルで、あなたとエージェントが同じドキュメントを並んで扱えます。macOS 対応。Windows では x64 版の
Illustrator が必要です。

- **チャット** — Illustrator からエージェントに書けます。何かを選択中なら「これを赤に」はその選択を指し、エージェントは
  メッセージとともにオブジェクト ID を受け取り、それだけを変更します。返答はパネルに表示されます。
- **画像の添付** — 画像ボタンでファイルを選ぶか、入力欄にスクリーンショットを貼り付けます。送信前にプレビューでき、送信した画像は会話履歴に残ります。
- **Codex** — Codex CLI をインストールし、パネルの「状態」タブで Codex を選択すると、ローカルブリッジが起動します。パネルから送ると、現在の選択と添付画像を渡して Codex が実行されます。[設定手順](docs/panel-plan.md#codex-bridge)。
- **会話 / 言語** — `+` で別の会話を始め、**会話** で以前の会話を再開できます。パネルはこの README と同じ 9 言語に対応し、既定は Illustrator の言語です（**状態** で変更）。
- **イベント** — エージェントは選択内容、前面のドキュメント、保存のタイミングを把握し、あなたを待つこともできます。
- **起こす** — Claude Code の [channels](https://code.claude.com/docs/en/channels) を使うと、パネルのメッセージで
  待機中のセッションが起動します。

インストールと設定：[README](README.md#chandelier-panel-experimental)（英語）。

<a id="how-it-works"></a>
## 仕組み

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/readme/how-it-works-dark.svg">
  <img alt="How a call travels: AI agent ⇄ MCP ⇄ Chandelier server (Node.js) ⇄ bridge (macOS JXA, Windows COM or the panel's socket) ⇄ Adobe Illustrator with the AIA runtime; previews, differences and preflight results go back to the agent" src="docs/assets/readme/how-it-works-light.svg" width="100%">
</picture>

ツールの呼び出しは 1 つの Apple event（macOS）または COM 呼び出し（Windows）になり、ランタイムのコマンドを 1 つ実行
します。Illustrator の再起動後、ランタイムは自動で読み込み直されます。パネルモードでは同じコマンドがパネル経由で届き
（1 回約 1.6 ms）、パネルはあなたの選択と入力をサーバーに送ります。アーキテクチャと設計判断：[plan](docs/plan.md)。

<a id="status"></a>
## ステータス

現在のリリース：**0.8.8**（2026-12-11）、macOS と Windows — npm、MCP Registry、Claude Code プラグイン、Claude Desktop
バンドル。0.8.0 の新機能：`scene` のトレースがよりきれいに。JPEG のにじみの帯や散らばった暗色は隣の領域に溶け込み、
細い線や茎は途切れず、小さな点（穴、ハイライト）は元の大きさで残ります。PerfectVector ベンチマーク：アンカー
8 324 → 7 399、一致率 98.04 → 98.81 %。さらに、28 種類の印刷物の仕様とセットアップ（`print-product` レシピ）。0.8.1 は印刷物を 6 種類追加（ドアハンガー、テーブルテント、無線綴じの表紙。計 34 種類）し、実地テストで見つかった問題を修正：PDF 書き出しはすべてのアートボードを含み、`preflight` は可変フォントを警告します。0.8.2 は参照画像との比較を修正し、再現ガイドを補足しました。0.8.3 では、月ごとに色を変えたカレンダーがその色を保ちます（`calendar-month` レシピ）。0.8.4 はトラッピングを追加：Illustrator のトラップによる自動トラップ（「Traps」レイヤー）、スミのオーバープリント、`preflight` の新しいチェック（ノックアウトするスミ、トラップのない境界）。0.8.5 は印刷チェックを追加（総インキ量、特色版、白抜きの小さな文字、安全領域、網点、重複した特色、画像プロファイル、バーコード）、EAN/QR コードのレシピ、トンボと印刷マーク、中綴じの面付け、色分解プレビュー。0.8.6 は修正版：`scene` で線に変換できない領域が消えなくなり、ツール一覧も小さくなりました。 0.8.7 はパネルを刷新（ライト／ダーク、CJK 入力、会話、画像の添付、中国語）し、Codex ブリッジ `codex-bridge` を追加。 0.8.8 でパネルが日本語を含む 9 言語に対応。

全リリース：[CHANGELOG](CHANGELOG.md)、今後の予定：[roadmap](docs/roadmap.md)、全ドキュメント（英語）：[docs](docs/README.md)。

<a id="support"></a>
## コントリビューター

パネルの新デザイン、セッション、画像の添付、CJK 入力、ライト／ダークのスキン、簡体字中国語、Codex ブリッジ（[#1](https://github.com/acidka/chandelier/pull/1)）を
提供してくれた [ChiayenGu](https://github.com/ChiayenGu) に感謝します。

## サポート

Chandelier は無料のオープンソースで、空き時間に開発しています。Illustrator での時間の節約に役立ったら、Ko-fi で
コーヒーをおごってください：

<a href="https://ko-fi.com/acidka"><img alt="Support me on Ko-fi" src="https://storage.ko-fi.com/cdn/kofi3.png?v=6" height="40"></a>

<a id="licence"></a>
## ライセンス

コード：[MIT](LICENSE)。ロゴとヒーロー画像は MIT ライセンスの対象外です：[brand](docs/brand.md#licence) を参照。
Adobe および Illustrator は Adobe Inc. の商標です。本プロジェクトは Adobe と提携しておらず、承認も受けていません。
