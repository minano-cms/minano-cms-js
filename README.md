# minano-cms-js

[みんなのCMS](https://minano-cms.net) の JavaScript パッケージです。

| パッケージ | 内容 |
|---|---|
| [`@minano-cms/sdk`](packages/sdk) | 公開API・管理API の SDK(依存なし) |
| [`@minano-cms/mcp`](packages/mcp) | Claude Code・Codex などから使う MCP サーバー |

Claude Code・Codex 向けのプラグインは [minano-cms/agent-plugins](https://github.com/minano-cms/agent-plugins) にあります。

> このリポジトリは、開発用のリポジトリから自動でコピーしているミラーです。Issue は歓迎します。Pull Request はこちらで取り込み直します。

## 開発

```sh
pnpm install
pnpm test
pnpm build
```

## ライセンス

MIT
