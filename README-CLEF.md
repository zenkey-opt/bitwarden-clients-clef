# Bitwarden Chrome Extension + Cloudflare Clef 自動入力フォーク

`bitwarden/clients` の Chrome 拡張機能（`apps/browser`）をベースに、**Cloudflare Workers AI の意思決定モデル `Clef` (`@cf/cloudflare/clef-flash` / `@cf/cloudflare/clef` / `@cf/cloudflare/clef-2`)** による高精度な入力欄自動判定と、フォーク元への自動追従パイプラインを追加したフォークです。

---

## 主な追加機能

### 1. Cloudflare Clef による入力欄自動判定（「Clefで自動入力」）
従来の Bitwarden 標準の自動入力はそのまま維持したうえで、**別枠の明示アクション**として「**Clefで自動入力**（Autofill with Clef）」を追加しています。

- **ポップアップ UI**:
  - アイテム一覧の各行メニュー（`⋮`）に **「Clefで自動入力」** を追加
  - アイテム詳細画面（ログイン・カード・個人情報）に **「Clefで自動入力」** ボタンを追加
- **右クリック（コンテキスト）メニュー**:
  - `Bitwarden` -> `Clefで自動入力` -> `ログイン (ID/PASS)` / `個人情報 (住所・氏名)` / `カード (クレジット)`
- **全アイテム種別・日本語フォーム固有の分割欄に対応**:
  - **ログイン**: ログインID / メールアドレス / 会員番号、パスワード、新規/確認パスワード、TOTP（6桁分割ボックスへの1桁ずつ分配にも対応）
  - **個人情報（住所・氏名）**:
    - 氏名一体型（漢字含む場合は `姓 名` 順、欧文は `First Last` 順に自動整形）および `姓` / `名` 分割
    - フリガナ（カスタムフィールド `フリガナ` / `セイ` / `メイ` 等から取得し、フォーム側の「カタカナ」「ひらがな」指定に合わせて自動変換）
    - 郵便番号（一体型・ハイフン有無自動調整、`上3桁` + `下4桁` の2分割欄対応）
    - 電話番号（一体型・ハイフン有無自動調整、`市外局番` - `市内局番` - `加入者番号` の3分割欄対応）
    - 都道府県 `<select>`（47都道府県の漢字・ローマ字・JIS都道府県コード `01`〜`47` 自動マッチ）および国 `<select>`
    - 市区町村・町名番地・建物名・一体型住所（都道府県や市区町村が別欄にある場合は重複連結を自動回避）
  - **クレジットカード**: カード名義、カード番号（一体型および4分割ボックス、Amex 4-6-5 にも対応）、有効期限（`MM/YY` 等の統合欄および月/年 `<select>` ドロップダウン）、セキュリティコード (CVV)、ブランド
  - **カスタムフィールド**: アイテムに設定された任意のカスタムフィールド名（値ではなく項目名のみ）を動的に選択肢へ追加し自動マッピング

### 2. プライバシー・セキュリティ設計
- **秘密情報ゼロ送信**: パスワード・カード番号・住所などの保管庫データ、ページ内の既存入力値 (`input.value`)、URL クエリ文字列は **一切外部へ送信されません**。
- Clef に送信されるのは匿名化されたフォーム構造メタデータ（`tag`, `type`, `id`, `name`, `placeholder`, `autocomplete`, 周辺ラベル文字列、`<select>` の先頭選択肢テキスト）のみです。
- ログインアイテムにおけるドメイン不一致時のフィッシング確認ダイアログ、HTTP ダウングレード警告、クロスオリジン iframe 警告、マスターパスワード再確認（Reprompt）にも対応しています。
- **フォーム構造キャッシュ**: `origin + pathname + フォーム構造ハッシュ` ごとに判定結果をローカル保存するため、同じフォームへの2回目以降の入力は API 通信なし（数ミリ秒）で完了します。

### 3. 両対応の Cloudflare Clef 接続方式
**設定 > 自動入力 > Cloudflare Clef 自動入力判定** から以下の2方式を切り替え可能です（接続テストボタン付き）：
1. **Cloudflare Worker プロキシ経由（推奨）**: 同梱の [`tools/clef-worker/`](./tools/clef-worker/README.md) をご自身の Cloudflare アカウントにデプロイ（Wrangler または OpenTofu）し、エンドポイント URL（例: `https://bitwarden-clef-proxy.<your-subdomain>.workers.dev/decide`）と Bearer 認証トークンを設定します。
2. **Cloudflare Workers AI REST API 直結**: `Cloudflare Account ID` + `API Token (Workers AI Run)` を拡張機能に直接設定して呼び出す方式にも対応しています。

---

## フォーク元（`bitwarden/clients`）バージョンアップ自動追従の仕組み

展開済み（Unpacked）のフォーク拡張機能でも最新版のセキュリティ修正・本体機能に追従し続けられるよう、以下の2層で構成されています。

1. **低侵襲モジュール設計**:
   - コアロジック・設定UI・多言語文字列はすべて `apps/browser/src/autofill/clef/` に完全分離し、競合が頻発する `_locales/*/messages.json`、`manifest.v3.json`、`libs/**`、`package.json` には一切変更を加えていません。
2. **GitHub Actions 自動追従パイプライン (`.github/workflows/clef-upstream-sync.yml`)**:
   - 毎日定期実行（および Actions タブからの手動実行 `workflow_dispatch`）で `bitwarden/clients` の新しい `browser-v*` タグを監視します。
   - `.clef-upstream.json` に記録されたベースコミットからの Clef パッチコミット群を新しい upstream タグ上へ自動リプレイ（cherry-pick）し、単体テストと Chrome Manifest V3 本番ビルドを実行します。
   - 成功すると `main` ブランチを更新（直前の `main` は `backup/pre-...` タグとして自動保全）し、**GitHub Releases に `bitwarden-clef-chrome-mv3-v*.zip` を自動公開**します。
   - 万一 upstream 側の破壊的変更で競合やビルドエラーが発生した場合は、`main` を壊さずに中断し、競合ファイル一覧と解消コマンドを記載した **GitHub Issue (`upstream-sync-conflict`) を自動起票**して通知します。
3. **ローカル展開フォルダの1コマンド更新スクリプト**:
   - Windows (PowerShell):
     ```powershell
     pwsh ./tools/update-local-extension.ps1 -InstallDir "$HOME\BitwardenClefExtension"
     ```
   - macOS / Linux:
     ```bash
     bash ./tools/update-local-extension.sh zenkey-opt/bitwarden-clients-clef "$HOME/BitwardenClefExtension"
     ```
   - 初回のみ Chrome の `chrome://extensions` で「デベロッパーモード」を ON にし、「パッケージ化されていない拡張機能を読み込む」から `$HOME\BitwardenClefExtension` を指定してください。以降は上記スクリプト実行後に `chrome://extensions` で更新ボタンを押すだけで最新 Release が反映されます。

> **ヒント（フォーク先リポジトリでの GitHub Actions 設定）**:
> フォーク直後は GitHub の仕様により Actions タブでの有効化が必要です。`https://github.com/zenkey-opt/bitwarden-clients-clef/actions` を開いて Workflow を有効化し、必要に応じて Bitwarden 本家の不要なワークフロー（`Build Desktop`, `Build Web`, `Chromatic` など）を Disable にして、`Clef Upstream Auto-Sync & Release` と `Build & Release Clef Chrome Extension` のみを有効にしておくことを推奨します。
