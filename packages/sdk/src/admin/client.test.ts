import { describe, expect, it, vi } from 'vitest';
import { createAdminClient } from './client.js';
import { MinanoCmsApiError } from '../errors.js';

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });
}

function setup(response: Response = jsonResponse({})) {
  const fetchMock = vi.fn().mockResolvedValue(response);
  const client = createAdminClient({ apiKey: 'sk_test', fetch: fetchMock });
  const call = (i = 0) => {
    const [url, init] = fetchMock.mock.calls[i] as [URL, RequestInit];
    return { url, init, headers: init.headers as Record<string, string> };
  };
  return { client, fetchMock, call };
}

describe('createAdminClient', () => {
  it('sends the secret key as a Bearer token to https://api.minano-cms.net/v1', async () => {
    const { client, call } = setup(jsonResponse({ items: [], total: 0 }));

    await client.contentTypes.list();

    expect(call().url.toString()).toBe('https://api.minano-cms.net/v1/content-types');
    expect(call().headers.Authorization).toBe('Bearer sk_test');
    expect(call().init.method).toBe('GET');
  });

  it('honors a baseUrl override', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({}));
    const client = createAdminClient({ apiKey: 'sk_test', baseUrl: 'http://localhost:8787/', fetch: fetchMock });

    await client.contentTypes.get('blog');

    expect((fetchMock.mock.calls[0]?.[0] as URL).toString()).toBe('http://localhost:8787/v1/content-types/blog');
  });

  it('requires an apiKey', () => {
    expect(() => createAdminClient({ apiKey: '', fetch: vi.fn() })).toThrow(/apiKey/);
  });

  it('entries.list serializes the query, omitting undefined values', async () => {
    const { client, call } = setup(jsonResponse({ items: [], total: 0 }));

    await client.entries.list('blog', { limit: 5, status: 'draft', hasDraft: false, q: undefined });

    expect(call().url.pathname).toBe('/v1/content-types/blog/entries');
    expect(call().url.search).toBe('?limit=5&status=draft&hasDraft=false');
  });

  it('entries.create posts { slug, data } as JSON', async () => {
    const { client, call } = setup(jsonResponse({ id: '01J' }, 201));

    const created = await client.entries.create('blog', { slug: 'hello', data: { title: 'Hello' } });

    expect(call().init.method).toBe('POST');
    expect(call().headers['Content-Type']).toBe('application/json');
    expect(JSON.parse(call().init.body as string)).toEqual({ slug: 'hello', data: { title: 'Hello' } });
    expect(created).toEqual({ id: '01J' });
  });

  it('entries.update / saveDraft / discardDraft use PATCH, PUT .../draft and DELETE .../draft', async () => {
    const fetchMock = vi.fn().mockImplementation(async () => jsonResponse({}));
    const client = createAdminClient({ apiKey: 'sk_test', fetch: fetchMock });

    await client.entries.update('blog', '01J', { data: { title: 'A' } });
    await client.entries.saveDraft('blog', '01J', { slug: 'a', data: { title: 'A' } });
    await client.entries.discardDraft('blog', '01J');

    const calls = fetchMock.mock.calls as Array<[URL, RequestInit]>;
    expect(calls.map(([url, init]) => `${init.method} ${url.pathname}`)).toEqual([
      'PATCH /v1/content-types/blog/entries/01J',
      'PUT /v1/content-types/blog/entries/01J/draft',
      'DELETE /v1/content-types/blog/entries/01J/draft',
    ]);
  });

  it('entries.publish sends {} for immediate publish and an ISO string for a Date schedule', async () => {
    const fetchMock = vi.fn().mockImplementation(async () => jsonResponse({}));
    const client = createAdminClient({ apiKey: 'sk_test', fetch: fetchMock });

    await client.entries.publish('blog', '01J');
    await client.entries.publish('blog', '01J', { scheduledAt: new Date('2026-12-01T08:00:00Z') });
    await client.entries.publish('blog', '01J', { scheduledAt: '2026-12-02T08:00:00.000Z' });

    const bodies = (fetchMock.mock.calls as Array<[URL, RequestInit]>).map(([, init]) => JSON.parse(init.body as string));
    expect(bodies).toEqual([
      {},
      { scheduledAt: '2026-12-01T08:00:00.000Z' },
      { scheduledAt: '2026-12-02T08:00:00.000Z' },
    ]);
    expect((fetchMock.mock.calls[0]?.[0] as URL).pathname).toBe('/v1/content-types/blog/entries/01J/publish');
  });

  it('publish sends publishedAt as ISO 8601 and keeps strings as given', async () => {
    const { client, fetchMock } = setup();
    fetchMock.mockImplementation(async () => jsonResponse({ id: '01J' }));

    await client.entries.publish('blog', '01J', { publishedAt: new Date('2019-02-28T01:26:51+09:00') });
    await client.entries.publish('blog', '01J', { publishedAt: '2019-02-28T01:26:51+09:00' });

    expect(fetchMock.mock.calls.map(([, init]) => JSON.parse((init as RequestInit).body as string))).toEqual([
      { publishedAt: '2019-02-27T16:26:51.000Z' },
      { publishedAt: '2019-02-28T01:26:51+09:00' },
    ]);
  });

  it('delete resolves to undefined on 204', async () => {
    const { client, call } = setup(new Response(null, { status: 204 }));

    await expect(client.entries.delete('blog', '01J')).resolves.toBeUndefined();
    expect(call().init.method).toBe('DELETE');
  });

  it('encodes path segments', async () => {
    const { client, call } = setup();

    await client.entries.get('blog', '../media?x=1');

    expect(call().url.pathname).toBe('/v1/content-types/blog/entries/..%2Fmedia%3Fx%3D1');
    expect(call().url.search).toBe('');
  });

  it('media.upload streams the raw file to /v1/media/upload?filename=...', async () => {
    const { client, call } = setup(jsonResponse({ id: '01M', url: 'https://acme-cms.minano-cms.net/media/x.png' }, 201));
    const file = new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], { type: 'image/png' });

    const media = await client.media.upload({ file, filename: 'cover image.png' });

    expect(call().init.method).toBe('POST');
    expect(call().url.pathname).toBe('/v1/media/upload');
    expect(call().url.searchParams.get('filename')).toBe('cover image.png');
    expect(call().headers['Content-Type']).toBe('image/png');
    expect(call().init.body).toBe(file);
    expect(media.id).toBe('01M');
  });

  it('throws MinanoCmsApiError with details and Retry-After on QUOTA_EXCEEDED', async () => {
    const details = { quota: 'secret_api', limit: 100, count: 100, month: '2026-11' };
    const { client } = setup(
      jsonResponse({ error: { code: 'QUOTA_EXCEEDED', message: 'quota exceeded', details } }, 429, { 'retry-after': '3600' }),
    );

    const error: MinanoCmsApiError = await client.media.list().catch((e) => e);

    expect(error).toBeInstanceOf(MinanoCmsApiError);
    expect(error.status).toBe(429);
    expect(error.code).toBe('QUOTA_EXCEEDED');
    expect(error.details).toEqual(details);
    expect(error.retryAfter).toBe(3600);
  });
});
