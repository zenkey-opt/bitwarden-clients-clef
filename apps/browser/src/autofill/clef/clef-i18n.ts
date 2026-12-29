export interface ClefLocalizedStrings {
  autofillWithClef: string;
  contextMenuRoot: string;
  contextMenuLogin: string;
  contextMenuIdentity: string;
  contextMenuCard: string;
  settingsSectionTitle: string;
  settingsSectionDesc: string;
  enableClefLabel: string;
  connectionModeLabel: string;
  connectionModeDirect: string;
  connectionModeWorker: string;
  accountIdLabel: string;
  accountIdHint: string;
  apiTokenLabel: string;
  apiTokenHint: string;
  workerUrlLabel: string;
  workerUrlHint: string;
  workerAuthTokenLabel: string;
  workerAuthTokenHint: string;
  modelLabel: string;
  confidenceThresholdLabel: string;
  confidenceThresholdHint: string;
  enableDomCacheLabel: string;
  enableDomCacheHint: string;
  onlyEmptyFieldsLabel: string;
  saveSettingsButton: string;
  settingsSavedToast: string;
  testConnectionButton: string;
  testingConnectionButton: string;
  clearCacheButton: string;
  cacheClearedToast: string;
  errorDisabled: string;
  errorNotConfigured: string;
  errorApiFailed: string;
  errorNoFieldsMatched: string;
  autofillSuccessToast: string;
}

const JA_STRINGS: Readonly<ClefLocalizedStrings> = Object.freeze({
  autofillWithClef: "Clefで自動入力",
  contextMenuRoot: "Clefで自動入力",
  contextMenuLogin: "ログイン (ID/PASS)",
  contextMenuIdentity: "個人情報 (住所・氏名)",
  contextMenuCard: "カード (クレジット)",
  settingsSectionTitle: "Cloudflare Clef 自動入力判定",
  settingsSectionDesc:
    "Cloudflare Workers AI の意思決定モデル Clef を使用して、フォームの入力欄（ID/PASS・住所・氏名・カード・分割欄）を自動判定します。保管庫の秘密情報や入力値は送信されず、DOMラベル構造のみが判定に使われます。",
  enableClefLabel: "「Clefで自動入力」機能を有効にする",
  connectionModeLabel: "接続方式",
  connectionModeDirect: "Cloudflare Workers AI REST API 直結 (Account ID + API Token)",
  connectionModeWorker: "Cloudflare Worker プロキシ / 互換エンドポイント URL",
  accountIdLabel: "Cloudflare Account ID",
  accountIdHint: "Cloudflare ダッシュボード右側に表示される 32 文字の Account ID",
  apiTokenLabel: "Cloudflare API Token (Workers AI Read/Run)",
  apiTokenHint: "Workers AI の実行権限を持つ API トークン（ローカルストレージにのみ保存）",
  workerUrlLabel: "Worker エンドポイント URL",
  workerUrlHint: "例: https://bitwarden-clef-proxy.<your-subdomain>.workers.dev/decide",
  workerAuthTokenLabel: "Worker 認証トークン (任意)",
  workerAuthTokenHint: "Worker 側で Bearer トークン認証を有効にしている場合に入力",
  modelLabel: "Clef モデル",
  confidenceThresholdLabel: "判定確信度のしきい値 (0.10 〜 0.95)",
  confidenceThresholdHint: "推奨: 0.45。高くすると誤入力が減り、低くすると曖昧な入力欄も対象になります。",
  enableDomCacheLabel: "フォーム構造の判定結果をローカルキャッシュする",
  enableDomCacheHint: "同じサイトの同一フォーム構造では2回目以降のAPI通信を省略して即座に入力します。",
  onlyEmptyFieldsLabel: "空欄のフィールドのみに入力する（入力済みの値を上書きしない）",
  saveSettingsButton: "Clef 設定を保存",
  settingsSavedToast: "Cloudflare Clef 設定を保存しました",
  testConnectionButton: "接続テスト",
  testingConnectionButton: "接続テスト中...",
  clearCacheButton: "判定キャッシュを消去",
  cacheClearedToast: "Clef の判定キャッシュを消去しました",
  errorDisabled: "Clef 自動入力が無効になっています（設定 > 自動入力 から有効化できます）",
  errorNotConfigured:
    "Cloudflare Clef の接続設定が未入力です（設定 > 自動入力 から Account ID / API Token または Worker URL を設定してください）",
  errorApiFailed: "Cloudflare Clef API の呼び出しに失敗しました",
  errorNoFieldsMatched: "Clef で対応する入力欄が見つかりませんでした",
  autofillSuccessToast: "Clef で自動入力しました",
});

const EN_STRINGS: Readonly<ClefLocalizedStrings> = Object.freeze({
  autofillWithClef: "Autofill with Clef",
  contextMenuRoot: "Autofill with Clef",
  contextMenuLogin: "Login (ID/Password)",
  contextMenuIdentity: "Identity (Name & Address)",
  contextMenuCard: "Card (Credit/Debit)",
  settingsSectionTitle: "Cloudflare Clef Field Detection",
  settingsSectionDesc:
    "Uses Cloudflare Workers AI Clef decision models to classify form inputs for logins, addresses, names, and cards. Vault secrets and field values are never sent—only anonymized DOM field labels and attributes.",
  enableClefLabel: "Enable Autofill with Clef",
  connectionModeLabel: "Connection mode",
  connectionModeDirect: "Cloudflare Workers AI REST API (Account ID + API Token)",
  connectionModeWorker: "Cloudflare Worker Proxy / Compatible Endpoint URL",
  accountIdLabel: "Cloudflare Account ID",
  accountIdHint: "32-character Account ID from your Cloudflare dashboard",
  apiTokenLabel: "Cloudflare API Token (Workers AI Run)",
  apiTokenHint: "API token with Workers AI permission (stored locally only)",
  workerUrlLabel: "Worker Endpoint URL",
  workerUrlHint: "Example: https://bitwarden-clef-proxy.<your-subdomain>.workers.dev/decide",
  workerAuthTokenLabel: "Worker Auth Token (Optional)",
  workerAuthTokenHint: "Optional Bearer token verified by your Cloudflare Worker",
  modelLabel: "Clef Model",
  confidenceThresholdLabel: "Confidence threshold (0.10 - 0.95)",
  confidenceThresholdHint:
    "Recommended: 0.45. Higher values are stricter; lower values fill more ambiguous inputs.",
  enableDomCacheLabel: "Cache form structure mappings locally",
  enableDomCacheHint:
    "Skips API calls on repeat visits to identical form layouts for instant autofill.",
  onlyEmptyFieldsLabel: "Only fill empty fields (do not overwrite existing values)",
  saveSettingsButton: "Save Clef settings",
  settingsSavedToast: "Cloudflare Clef settings saved",
  testConnectionButton: "Test connection",
  testingConnectionButton: "Testing...",
  clearCacheButton: "Clear mapping cache",
  cacheClearedToast: "Cleared Clef mapping cache",
  errorDisabled: "Clef autofill is disabled (enable it in Settings > Autofill).",
  errorNotConfigured:
    "Cloudflare Clef is not configured yet (set Account ID / API Token or Worker URL in Settings > Autofill).",
  errorApiFailed: "Cloudflare Clef API request failed",
  errorNoFieldsMatched: "Clef found no matching input fields on this page",
  autofillSuccessToast: "Autofilled with Clef",
});

export function getClefStrings(locale?: string | null): Readonly<ClefLocalizedStrings> {
  const normalized = (locale ?? "").toLowerCase();
  if (normalized.startsWith("ja")) {
    return JA_STRINGS;
  }
  return EN_STRINGS;
}
