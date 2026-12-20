# @minano-cms/mcp

[みんなのCMS](https://minano-cms.net) の MCP サーバーです。Claude Code や Codex などの MCP クライアントから、
エントリの作成・更新・公開・予約公開と、メディアのアップロードができます。

## 準備

管理画面(https://app.minano-cms.net)の「APIキー」でシークレットキー(`sk_...`)を発行し、環境変数 `MINANO_CMS_API_KEY` に入れます。

```sh
export MINANO_CMS_API_KEY=sk_...
```

## Claude Code

プラグインで入れるのがかんたんです(MCP サーバーと、使い方のスキルがまとめて入ります)。

```
/plugin marketplace add minano-cms/agent-plugins
/plugin install minano-cms@minano-cms
```

MCP サーバーだけを入れるなら:

```sh
claude mcp add minano-cms -e MINANO_CMS_API_KEY=$MINANO_CMS_API_KEY -- npx -y @minano-cms/mcp@0
```

## Codex

`~/.codex/config.toml`:

```toml
[mcp_servers.minano-cms]
command = "npx"
args = ["-y", "@minano-cms/mcp@0"]
env_vars = ["MINANO_CMS_API_KEY"]
```

## ツール

| ツール | 内容 |
|---|---|
| `list_content_types` / `get_content_type` | コンテンツタイプとフィールドの定義 |
| `list_entries` / `get_entry` | エントリの一覧(長い文字列は切り詰め)・取得 |
| `create_entry` | 下書きの作成 |
| `update_entry` | 直接の更新(公開中でもすぐ変わる) |
| `save_entry_draft` | 公開中のエントリに未公開の変更を保存 |
| `publish_entry` | 公開・予約公開(`scheduledAt` は ISO 8601。例: `2026-12-01T17:00:00+09:00`)。`publishedAt` で過去の公開日時を指定できる |
| `unpublish_entry` | 下書きに戻す(予約の取り消しも) |
| `list_media` / `upload_media` | メディアの一覧 / ローカルのファイルのアップロード |

エントリとメディアの削除は、誤操作を避けるために入れていません。

## 環境変数

| 名前 | 必須 | 説明 |
|---|---|---|
| `MINANO_CMS_API_KEY` | ○ | シークレットキー(`sk_...`) |
| `MINANO_CMS_API_URL` | — | 管理API のオリジン(既定 `https://api.minano-cms.net`) |

シークレットキーのリクエストは、読み取りも含めて1回ごとに数えられます。Free プランは月100リクエストまで、
Pro プランとトッピング「シークレットAPI 無制限」は無制限です。

## ライセンス

MIT
