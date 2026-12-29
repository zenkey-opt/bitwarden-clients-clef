# Bitwarden Clef Proxy (Cloudflare Worker)

ブラウザ拡張機能に Cloudflare Account API Token を直接保持させず、Workers AI のネイティブバインディング (`env.AI.run`) 経由で高速に `@cf/cloudflare/clef-flash` / `@cf/cloudflare/clef` を呼び出すための軽量プロキシ Worker です。

## デプロイ手順

### 方法 A: Wrangler でデプロイする場合

```bash
cd tools/clef-worker

# (推奨) 拡張機能との認証用 Bearer トークンを設定
npx wrangler secret put CLEF_WORKER_AUTH_TOKEN

# Cloudflare Workers へデプロイ
npx wrangler deploy
```

### 方法 B: OpenTofu / Terraform (`cloudflare/cloudflare` v5) で管理する場合

[`opentofu.tf.example`](./opentofu.tf.example) を参考に、`cloudflare_workers_script`（`ai` バインディング + `secret_text` Bearer トークン）および必要に応じて `cloudflare_workers_custom_domain` を定義して `tofu apply` してください。

## 拡張機能側の設定

1. Bitwarden 拡張機能のポップアップを開き、**設定 (Settings) > 自動入力 (Autofill)** へ移動します。
2. **Cloudflare Clef 自動入力判定** セクションで以下を設定します：
   - **接続方式**: `Cloudflare Worker プロキシ / 互換エンドポイント URL`
   - **Worker エンドポイント URL**: デプロイした Worker の `/decide` URL（例: `https://bitwarden-clef-proxy.<your-subdomain>.workers.dev/decide`）
   - **Worker 認証トークン**: `CLEF_WORKER_AUTH_TOKEN` に設定した Bearer トークン文字列
3. **接続テスト** をクリックして `OK (...ms, choice=login_username)` が表示されることを確認し、**Clef 設定を保存** を押します。
