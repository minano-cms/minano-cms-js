import { readFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { MinanoCmsApiError, type MinanoCmsAdminClient, type MinanoCmsAdminEntry } from '@minano-cms/sdk/admin';

declare const __PACKAGE_VERSION__: string;
const VERSION = typeof __PACKAGE_VERSION__ === 'string' ? __PACKAGE_VERSION__ : '0.0.0-dev';

const QUOTA_NOTE =
  'シークレットキーのリクエストは1回ごとに数えられます(Free プランは月100リクエストまで。Pro とトッピング「シークレットAPI 無制限」は無制限)。';

const ENTRY_STATUS = z.enum(['draft', 'scheduled', 'published']);
const typeArg = z.string().min(1).describe('コンテンツタイプのスラグ(例: articles)');
const idArg = z.string().min(1).describe('エントリのID');
const dataArg = z
  .record(z.string(), z.unknown())
  .describe('フィールドのキーごとの値。image / file フィールドにはメディアIDを、field_group フィールドにはフィールドグループのアイテムIDを、field_group_list フィールドにはアイテムIDの配列(順序を保つ。先頭が主)を入れる');

function ok(value: unknown): CallToolResult {
  return { content: [{ type: 'text', text: JSON.stringify(value, null, 2) }] };
}

function fail(error: unknown): CallToolResult {
  if (error instanceof MinanoCmsApiError) {
    const hint =
      error.code === 'QUOTA_EXCEEDED'
        ? '今月のシークレットキーのリクエスト数が上限に達しました。翌月1日(UTC)に数え直されます。Pro プランかトッピング「シークレットAPI 無制限」で無制限になります。'
        : undefined;
    return {
      isError: true,
      content: [
        {
          type: 'text',
          text: JSON.stringify(
            { status: error.status, code: error.code, message: error.message, details: error.details, ...(hint ? { hint } : {}) },
            null,
            2,
          ),
        },
      ],
    };
  }
  return { isError: true, content: [{ type: 'text', text: error instanceof Error ? error.message : String(error) }] };
}

async function run(fn: () => Promise<unknown>): Promise<CallToolResult> {
  try {
    return ok(await fn());
  } catch (error) {
    return fail(error);
  }
}

const PREVIEW_LENGTH = 120;

/** 一覧では本文などの長い文字列を切り詰めて、会話に流れる量を抑える */
function summarizeEntry(entry: MinanoCmsAdminEntry) {
  const data = Object.fromEntries(
    Object.entries(entry.data).map(([key, value]) => [
      key,
      typeof value === 'string' && value.length > PREVIEW_LENGTH ? `${value.slice(0, PREVIEW_LENGTH)}…` : value,
    ]),
  );
  return {
    id: entry.id,
    slug: entry.slug,
    status: entry.status,
    scheduledAt: entry.scheduledAt,
    publishedAt: entry.publishedAt,
    updatedAt: entry.updatedAt,
    hasDraft: entry.draft !== null,
    data,
  };
}

export function createServer(client: MinanoCmsAdminClient): McpServer {
  const server = new McpServer(
    { name: 'minano-cms', version: VERSION },
    {
      instructions:
        'みんなのCMS(https://minano-cms.net)の管理API をシークレットキーで操作します。' +
        'エントリを作る前に get_content_type でフィールドの定義を確かめてください。' +
        'エントリは下書きとして作られ、publish_entry で公開・予約公開します。日時は ISO 8601(UTC は Z、日本時間は +09:00)。' +
        QUOTA_NOTE,
    },
  );

  server.registerTool(
    'list_content_types',
    {
      title: 'コンテンツタイプの一覧',
      description: `テナントのコンテンツタイプ(スラグ・名前・フィールド)を一覧します。${QUOTA_NOTE}`,
      inputSchema: {},
      annotations: { readOnlyHint: true },
    },
    () =>
      run(async () => {
        const { items } = await client.contentTypes.list();
        return items.map(({ slug, name, fields }) => ({ slug, name, fields }));
      }),
  );

  server.registerTool(
    'get_content_type',
    {
      title: 'コンテンツタイプの取得',
      description: 'コンテンツタイプ1件のフィールドの定義(キー・型・必須)とスラグの自動生成ルールを返します。',
      inputSchema: { slug: typeArg },
      annotations: { readOnlyHint: true },
    },
    ({ slug }) => run(() => client.contentTypes.get(slug)),
  );

  server.registerTool(
    'list_entries',
    {
      title: 'エントリの一覧',
      description:
        'エントリを新しく更新した順に一覧します。長い文字列は先頭だけに切り詰めます(全文は get_entry)。',
      inputSchema: {
        type: typeArg,
        limit: z.number().int().min(1).max(100).optional().describe('1〜100(既定 20)'),
        offset: z.number().int().min(0).optional(),
        status: ENTRY_STATUS.optional().describe('予約時刻を過ぎた scheduled は published として扱う'),
        q: z.string().max(100).optional().describe('スラグ・フィールドの値の部分一致'),
      },
      annotations: { readOnlyHint: true },
    },
    ({ type, limit, offset, status, q }) =>
      run(async () => {
        const result = await client.entries.list(type, {
          limit,
          offset,
          effectiveStatus: status,
          q,
          sortField: 'updatedAt',
          sortDirection: 'desc',
        });
        return { total: result.total, items: result.items.map(summarizeEntry) };
      }),
  );

  server.registerTool(
    'get_entry',
    {
      title: 'エントリの取得',
      description: 'エントリ1件をすべてのフィールドの値と、未公開の変更(draft)を含めて返します。',
      inputSchema: { type: typeArg, id: idArg },
      annotations: { readOnlyHint: true },
    },
    ({ type, id }) => run(() => client.entries.get(type, id)),
  );

  server.registerTool(
    'create_entry',
    {
      title: 'エントリの作成',
      description:
        'エントリを下書きとして作ります(公開はされません)。slug を省くとコンテンツタイプのルールで自動生成します。必須フィールドは公開するときに確かめられます。',
      inputSchema: {
        type: typeArg,
        slug: z.string().optional().describe('3〜32文字の英小文字・数字・ハイフン'),
        data: dataArg,
      },
    },
    ({ type, slug, data }) => run(() => client.entries.create(type, slug === undefined ? { data } : { slug, data })),
  );

  server.registerTool(
    'update_entry',
    {
      title: 'エントリの更新',
      description:
        'エントリの slug・フィールドの値を直接書き換えます。公開中のエントリはすぐに公開内容が変わります。公開中の内容を変えずに直したいときは save_entry_draft を使ってください。data は渡したキーだけでなく全体を置き換えるので、get_entry の値をもとに作ってください。',
      inputSchema: { type: typeArg, id: idArg, slug: z.string().optional(), data: dataArg.optional() },
      annotations: { destructiveHint: true, idempotentHint: true },
    },
    ({ type, id, slug, data }) =>
      run(() =>
        client.entries.update(type, id, {
          ...(slug === undefined ? {} : { slug }),
          ...(data === undefined ? {} : { data }),
        }),
      ),
  );

  server.registerTool(
    'save_entry_draft',
    {
      title: '未公開の変更として保存',
      description:
        '公開中のエントリに、公開内容を変えずに変更を保存します(次に publish_entry したときに反映)。下書きのエントリには直接保存します。',
      inputSchema: { type: typeArg, id: idArg, slug: z.string(), data: dataArg },
      annotations: { idempotentHint: true },
    },
    ({ type, id, slug, data }) => run(() => client.entries.saveDraft(type, id, { slug, data })),
  );

  server.registerTool(
    'publish_entry',
    {
      title: 'エントリの公開・予約公開',
      description:
        'scheduledAt を省くとすぐに公開し、指定すると予約公開します(1分後〜1年以内、ISO 8601。例: 2026-12-01T17:00:00+09:00)。予約済みのエントリにもう一度呼ぶと予約時刻を変えられます。過去の記事を移すときは publishedAt に元の公開日時を渡すと、その日時で公開します(公開中のエントリでは公開日時を変えます。scheduledAt とは同時に指定できません)。未公開の変更があれば取り込んでから公開します。',
      inputSchema: {
        type: typeArg,
        id: idArg,
        scheduledAt: z.string().optional().describe('予約公開の日時(ISO 8601)'),
        publishedAt: z
          .string()
          .optional()
          .describe('公開日時として記録する過去の日時(ISO 8601、タイムゾーン付き)。指定が無ければ公開した時刻'),
      },
    },
    ({ type, id, scheduledAt, publishedAt }) =>
      run(async () => {
        if (scheduledAt !== undefined && Number.isNaN(Date.parse(scheduledAt))) {
          throw new Error(`scheduledAt is not a valid ISO 8601 date: ${scheduledAt}`);
        }
        // publishedAt はそのまま送り、タイムゾーンの有無を含めてサーバーに検証させる
        // (Date にすると、タイムゾーンの無い日時がこのマシンの時刻として解釈されてしまう)。
        const entry = await client.entries.publish(type, id, {
          ...(scheduledAt === undefined ? {} : { scheduledAt: new Date(scheduledAt) }),
          ...(publishedAt === undefined ? {} : { publishedAt }),
        });
        return summarizeEntry(entry);
      }),
  );

  server.registerTool(
    'unpublish_entry',
    {
      title: 'エントリを下書きに戻す',
      description: '公開中のエントリを非公開(下書き)に戻します。予約中なら予約を取り消します。',
      inputSchema: { type: typeArg, id: idArg },
      annotations: { destructiveHint: true, idempotentHint: true },
    },
    ({ type, id }) => run(async () => summarizeEntry(await client.entries.unpublish(type, id))),
  );

  server.registerTool(
    'list_media',
    {
      title: 'メディアの一覧',
      description: 'アップロード済みの画像・ファイルを新しい順に一覧します。',
      inputSchema: {
        limit: z.number().int().min(1).max(100).optional(),
        offset: z.number().int().min(0).optional(),
        kind: z.enum(['image', 'file']).optional(),
      },
      annotations: { readOnlyHint: true },
    },
    ({ limit, offset, kind }) => run(() => client.media.list({ limit, offset, kind })),
  );

  server.registerTool(
    'upload_media',
    {
      title: 'メディアのアップロード',
      description:
        'ローカルのファイルをアップロードし、メディアID と配信URL を返します。メディアID は image / file フィールドの値に、URL は Markdown 本文の画像に使えます。画像は10MBまで(画像以外のファイルはトッピング「ファイル」が必要)。',
      inputSchema: {
        path: z.string().min(1).describe('アップロードするファイルのパス'),
        filename: z.string().min(1).max(255).optional().describe('保存するファイル名(省略時はパスの末尾)'),
      },
    },
    ({ path, filename }) =>
      run(async () => {
        const bytes = await readFile(path);
        return client.media.upload({ file: new Blob([bytes]), filename: filename ?? basename(path) });
      }),
  );

  return server;
}
