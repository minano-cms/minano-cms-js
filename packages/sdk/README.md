# @minano-cms/sdk

[みんなのCMS](https://minano-cms.net) の JavaScript / TypeScript SDK です。依存パッケージはありません。

- `@minano-cms/sdk`: 公開API(公開キー `pk_...`)からコンテンツを取得し、フォームを送信します。ブラウザからも使えます。
- `@minano-cms/sdk/admin`: 管理API(シークレットキー `sk_...`)でエントリの作成・更新・公開・予約公開、メディアのアップロードをします。サーバーやスクリプトから使います。

## インストール

```sh
npm install @minano-cms/sdk
```

ESM のみです。Node.js 18 以降、ブラウザ、Cloudflare Workers などの `fetch` がある環境で動きます。

## 使い方

```ts
import { createClient } from '@minano-cms/sdk';

const client = createClient({
  serviceDomain: 'acme', // https://acme-cms.minano-cms.net を呼ぶ
  apiKey: 'pk_xxxxxxxx', // public_read APIキー
});

type Blog = {
  title: string;
  body: string;
};

// 一覧
const { items, total } = await client.getList<Blog>({
  endpoint: 'blog',
  queries: { limit: 10, order: '-publishedAt' },
});

// 単体
const entry = await client.getListDetail<Blog>({
  endpoint: 'blog',
  slug: 'hello-world',
});

// slug の有無で自動的に一覧/単体を振り分ける便利メソッド
const listOrDetail = await client.get<Blog>({ endpoint: 'blog' });

// markdown フィールドをサニタイズ済みの HTML で受け取る(`?body[fmt]=html`)。一覧・単体のどちらでも指定できる
const article = await client.getListDetail<Blog>({
  endpoint: 'blog',
  slug: 'hello-world',
  queries: { formats: { body: 'html' } },
});
```

`limit` は 1〜100(省略時 20)、`offset` は 0 以上(省略時 0)、`order` は `-publishedAt`(新しい順、既定)か `publishedAt`。
`formats` は markdown フィールドのキーごとに `html` か `text`(既定。Markdown 原文)。markdown 以外のフィールドは無視される。

## フォームの送信

APIキーは不要。サーバーはリクエストの `Origin` がフォームの「送信を受け付けるドメイン」に入っているかを確かめるので、
そのドメインのページ(ブラウザ)から呼ぶ。トッピング `forms` が無効・フォームが無い・締切は `NOT_FOUND`。

```ts
const client = createClient({ serviceDomain: 'acme' }); // 送信だけなら apiKey は不要

try {
  const { id, createdAt } = await client.submitForm({
    slug: 'contact',
    data: { name: '山田', email: 'yamada@example.com', message: '...' },
    honeypot: hiddenInput.value, // 人には見えない入力欄(ボット対策)。使わなければ省略
  });
} catch (e) {
  if (e instanceof MinanoCmsApiError && e.code === 'VALIDATION_ERROR') {
    console.log(e.details); // 項目ごとの問題
  }
}
```

エントリの形は常に `{ id, slug, publishedAt, data, media, fieldGroups }`(`data` がコンテンツタイプのフィールド)。
image フィールドの `data` の値は media ID なので、画像URLは `media.{フィールドキー}?.src` から取得する
(未設定・削除済みの場合は `null`)。
フィールドグループのフィールドの `data` の値はアイテムIDなので、中身は `fieldGroups.{フィールドキー}?.data`、
アイテム内の画像URLは `fieldGroups.{フィールドキー}?.media.{アイテムのフィールドキー}?.src` から取得する。

## オプション

| フィールド | 必須 | 説明 |
|---|---|---|
| `serviceDomain` | ○ | テナントスラッグ。`https://${serviceDomain}-cms.minano-cms.net` に対してリクエストする |
| `apiKey` | コンテンツの取得では○ | `X-API-KEY` ヘッダで送る public_read APIキー(`pk_...`)。フォームの送信だけなら不要 |
| `baseUrl` | — | 上級者向け。オリジン全体を上書きする(例: ローカルの `wrangler dev` に向ける `http://demo-cms.localhost:8788`) |
| `fetch` | — | `fetch` がグローバルに無い環境向けのカスタム実装 |

## エラー

非2xxレスポンスは `MinanoCmsApiError`(`status` / `code` / `message` / `details`)を throw する。
`details` は `VALIDATION_ERROR` のときの項目ごとの問題(無ければ `undefined`)。
`code` は API のエラーコード(`NOT_FOUND`、`VALIDATION_ERROR`、`QUOTA_EXCEEDED` など)そのまま。
`retryAfter` は 429 のときの `Retry-After`(秒)。

```ts
import { MinanoCmsApiError } from '@minano-cms/sdk';

try {
  await client.getListDetail({ endpoint: 'blog', slug: 'missing' });
} catch (e) {
  if (e instanceof MinanoCmsApiError && e.code === 'NOT_FOUND') {
    // ...
  }
}
```

## 管理API(シークレットキー)

シークレットキー(`sk_...`)は管理画面の「APIキー」で発行します。テナントのコンテンツを書き換えられる強い権限を持つので、
**ブラウザやリポジトリに置かず**、サーバーの環境変数などから渡してください。

```ts
import { readFile } from 'node:fs/promises';
import { createAdminClient } from '@minano-cms/sdk/admin';

const admin = createAdminClient({ apiKey: process.env.MINANO_CMS_API_KEY! });

// フィールドの定義を確かめる
const contentType = await admin.contentTypes.get('blog');

// 画像をアップロードして、image フィールドに入れる
const cover = await admin.media.upload({
  file: new Blob([await readFile('cover.png')]),
  filename: 'cover.png',
});

// 下書きを作る(slug を省くと自動生成)
const entry = await admin.entries.create('blog', {
  slug: 'hello-world',
  data: { title: 'こんにちは', cover: cover.id, body: '# 本文' },
});

// 予約公開する(すぐ公開するなら引数を省く)
await admin.entries.publish('blog', entry.id, { scheduledAt: new Date('2026-12-01T17:00:00+09:00') });
```

| メソッド | API |
|---|---|
| `contentTypes.list()` / `contentTypes.get(slug)` | コンテンツタイプの一覧・取得 |
| `entries.list(type, query?)` | エントリの一覧(`limit` / `offset` / `status` / `effectiveStatus` / `hasDraft` / `q` / `sortField` / `sortDirection`) |
| `entries.get(type, id)` | エントリの取得(未公開の変更 `draft` を含む) |
| `entries.create(type, { slug?, data })` | 下書きの作成 |
| `entries.update(type, id, { slug?, data? })` | 直接の更新(公開中でもすぐ変わる) |
| `entries.saveDraft(type, id, { slug, data })` / `entries.discardDraft(type, id)` | 公開中のエントリに未公開の変更を保存 / 破棄 |
| `entries.publish(type, id, { scheduledAt? })` | 公開・予約公開(予約は1分後〜1年以内) |
| `entries.unpublish(type, id)` | 下書きに戻す(予約の取り消しも) |
| `entries.delete(type, id)` | 削除 |
| `media.list(query?)` / `media.get(id)` | メディアの一覧・取得 |
| `media.upload({ file, filename })` | アップロード(画像は10MBまで。画像以外はトッピング「ファイル」が必要) |
| `media.delete(id)` | 削除 |

シークレットキーのリクエストは、読み取りも含めて1回ごとに数えられます。Free プランは月100リクエストまでで、
超えると翌月1日(UTC)まで `QUOTA_EXCEEDED`(429)になります。Pro プランとトッピング「シークレットAPI 無制限」は無制限です。

## ライセンス

MIT
