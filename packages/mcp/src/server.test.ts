import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { describe, expect, it, vi } from 'vitest';
import { createAdminClient } from '@minano-cms/sdk/admin';
import { createServer } from './server.js';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

const entry = {
  id: '01J',
  slug: 'hello',
  status: 'draft',
  data: { title: 'Hello', body: 'x'.repeat(500) },
  scheduledAt: null,
  publishedAt: null,
  createdAt: '2026-11-22T00:00:00.000Z',
  updatedAt: '2026-11-22T00:00:00.000Z',
  createdBy: null,
  updatedBy: null,
  publishedBy: null,
  draft: null,
};

async function connect(fetchMock: typeof fetch) {
  const server = createServer(createAdminClient({ apiKey: 'sk_test', fetch: fetchMock }));
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'test', version: '0.0.0' });
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  return client;
}

function parse(result: Awaited<ReturnType<Client['callTool']>>): unknown {
  const content = result.content as Array<{ type: string; text: string }>;
  return JSON.parse(content[0]?.text ?? 'null');
}

describe('minano-cms MCP server', () => {
  it('lists the tools without any delete tool', async () => {
    const client = await connect(vi.fn());

    const { tools } = await client.listTools();

    expect(tools.map((t) => t.name).sort()).toEqual([
      'create_entry',
      'get_content_type',
      'get_entry',
      'list_content_types',
      'list_entries',
      'list_media',
      'publish_entry',
      'save_entry_draft',
      'unpublish_entry',
      'update_entry',
      'upload_media',
    ]);
  });

  it('list_entries truncates long strings and filters by effective status', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse({ items: [entry], total: 1 }));
    const client = await connect(fetchMock);

    const result = await client.callTool({ name: 'list_entries', arguments: { type: 'articles', status: 'published' } });

    const url = fetchMock.mock.calls[0]?.[0] as URL;
    expect(url.pathname).toBe('/v1/content-types/articles/entries');
    expect(url.searchParams.get('effectiveStatus')).toBe('published');
    expect(url.searchParams.get('sortField')).toBe('updatedAt');
    const body = parse(result) as { total: number; items: Array<{ data: { body: string }; hasDraft: boolean }> };
    expect(body.total).toBe(1);
    expect(body.items[0]?.data.body).toHaveLength(121);
    expect(body.items[0]?.hasDraft).toBe(false);
  });

  it('publish_entry converts a +09:00 time to UTC', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse({ ...entry, status: 'scheduled' }));
    const client = await connect(fetchMock);

    await client.callTool({
      name: 'publish_entry',
      arguments: { type: 'articles', id: '01J', scheduledAt: '2026-12-01T17:00:00+09:00' },
    });

    const init = fetchMock.mock.calls[0]?.[1] as RequestInit;
    expect(JSON.parse(init.body as string)).toEqual({ scheduledAt: '2026-12-01T08:00:00.000Z' });
  });

  it('publish_entry passes publishedAt through unchanged', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse({ ...entry, status: 'published' }));
    const client = await connect(fetchMock);

    await client.callTool({
      name: 'publish_entry',
      arguments: { type: 'articles', id: '01J', publishedAt: '2019-02-28T01:26:51+09:00' },
    });

    const init = fetchMock.mock.calls[0]?.[1] as RequestInit;
    expect(JSON.parse(init.body as string)).toEqual({ publishedAt: '2019-02-28T01:26:51+09:00' });
  });

  it('publish_entry rejects an invalid date without calling the API', async () => {
    const fetchMock = vi.fn<typeof fetch>();
    const client = await connect(fetchMock);

    const result = await client.callTool({
      name: 'publish_entry',
      arguments: { type: 'articles', id: '01J', scheduledAt: 'tomorrow' },
    });

    expect(result.isError).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('returns API errors as tool errors with a hint for QUOTA_EXCEEDED', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(jsonResponse({ error: { code: 'QUOTA_EXCEEDED', message: 'quota exceeded' } }, 429));
    const client = await connect(fetchMock);

    const result = await client.callTool({ name: 'list_content_types', arguments: {} });

    expect(result.isError).toBe(true);
    expect(parse(result)).toMatchObject({ status: 429, code: 'QUOTA_EXCEEDED', hint: expect.any(String) });
  });

  it('upload_media reads the local file and uses its basename', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'minano-cms-mcp-'));
    const path = join(dir, 'cover.png');
    await writeFile(path, new Uint8Array([0x89, 0x50, 0x4e, 0x47]));
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse({ id: '01M', url: 'https://x/media/cover.png' }, 201));
    const client = await connect(fetchMock);

    const result = await client.callTool({ name: 'upload_media', arguments: { path } });

    const [url, init] = fetchMock.mock.calls[0] as [URL, RequestInit];
    expect(url.pathname).toBe('/v1/media/upload');
    expect(url.searchParams.get('filename')).toBe('cover.png');
    expect(new Uint8Array(await (init.body as Blob).arrayBuffer())).toEqual(new Uint8Array([0x89, 0x50, 0x4e, 0x47]));
    expect(parse(result)).toMatchObject({ id: '01M' });
  });
});
