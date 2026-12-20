import { describe, expect, it, vi } from 'vitest';
import { createClient } from './client.js';
import { MinanoCmsApiError } from './errors.js';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('createClient', () => {
  it('builds requests against `${serviceDomain}-cms.minano-cms.net` with the X-API-KEY header', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ items: [], total: 0 }));
    const client = createClient({ serviceDomain: 'acme', apiKey: 'pk_test', fetch: fetchMock });

    await client.getList({ endpoint: 'blog' });

    const [url, init] = fetchMock.mock.calls[0] as [URL, RequestInit];
    expect(url.toString()).toBe('https://acme-cms.minano-cms.net/api/v1/blog');
    expect((init.headers as Record<string, string>)['X-API-KEY']).toBe('pk_test');
  });

  it('honors an explicit baseUrl override for local/dev testing', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ items: [], total: 0 }));
    const client = createClient({
      serviceDomain: 'acme',
      apiKey: 'pk_test',
      baseUrl: 'http://demo-cms.localhost:8788',
      fetch: fetchMock,
    });

    await client.getList({ endpoint: 'blog' });

    const [url] = fetchMock.mock.calls[0] as [URL];
    expect(url.toString()).toBe('http://demo-cms.localhost:8788/api/v1/blog');
  });

  it('getList serializes limit/offset/order as query params, omitting undefined ones', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ items: [], total: 0 }));
    const client = createClient({ serviceDomain: 'acme', apiKey: 'pk_test', fetch: fetchMock });

    await client.getList({ endpoint: 'blog', queries: { limit: 10, order: '-publishedAt' } });

    const [url] = fetchMock.mock.calls[0] as [URL];
    expect(url.search).toBe('?limit=10&order=-publishedAt');
  });

  it('getListDetail requests /:endpoint/:slug and returns the entry', async () => {
    const entry = { id: '01H', slug: 'hello-world', publishedAt: '2026-07-01T09:00:00Z', data: {} };
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(entry));
    const client = createClient({ serviceDomain: 'acme', apiKey: 'pk_test', fetch: fetchMock });

    const result = await client.getListDetail({ endpoint: 'blog', slug: 'hello-world' });

    const [url] = fetchMock.mock.calls[0] as [URL];
    expect(url.toString()).toBe('https://acme-cms.minano-cms.net/api/v1/blog/hello-world');
    expect(result).toEqual(entry);
  });

  it('get dispatches to getList when no slug is given, and getListDetail when one is', async () => {
    const fetchMock = vi.fn().mockImplementation(async () => jsonResponse({ items: [], total: 0 }));
    const client = createClient({ serviceDomain: 'acme', apiKey: 'pk_test', fetch: fetchMock });

    await client.get({ endpoint: 'blog' });
    expect(fetchMock.mock.calls[0]?.[0].toString()).toBe(
      'https://acme-cms.minano-cms.net/api/v1/blog',
    );

    await client.get({ endpoint: 'blog', slug: 'hello-world' });
    expect(fetchMock.mock.calls[1]?.[0].toString()).toBe(
      'https://acme-cms.minano-cms.net/api/v1/blog/hello-world',
    );
  });

  it('throws MinanoCmsApiError with the documented error body on non-2xx responses', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        jsonResponse({ error: { code: 'NOT_FOUND', message: 'entry not found' } }, 404),
      );
    const client = createClient({ serviceDomain: 'acme', apiKey: 'pk_test', fetch: fetchMock });

    await expect(client.getListDetail({ endpoint: 'blog', slug: 'missing' })).rejects.toMatchObject(
      {
        name: 'MinanoCmsApiError',
        status: 404,
        code: 'NOT_FOUND',
        message: 'entry not found',
      },
    );
  });

  it('falls back to status/statusText when the error body is not the documented shape', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response('', { status: 500, statusText: 'Internal Server Error' }));
    const client = createClient({ serviceDomain: 'acme', apiKey: 'pk_test', fetch: fetchMock });

    const error: MinanoCmsApiError = await client.getList({ endpoint: 'blog' }).catch((e) => e);
    expect(error).toBeInstanceOf(MinanoCmsApiError);
    expect(error.status).toBe(500);
    expect(error.code).toBe('UNKNOWN');
  });

  it('sends formats as {field}[fmt] on both list and detail requests', async () => {
    const fetchMock = vi.fn().mockImplementation(async () => jsonResponse({ items: [], total: 0 }));
    const client = createClient({ serviceDomain: 'acme', apiKey: 'pk_test', fetch: fetchMock });

    await client.getList({ endpoint: 'blog', queries: { limit: 3, formats: { body: 'html' } } });
    await client.getListDetail({ endpoint: 'blog', slug: 'hello', queries: { formats: { body: 'html', note: 'text' } } });

    const listUrl = fetchMock.mock.calls[0]?.[0] as URL;
    expect(listUrl.searchParams.get('limit')).toBe('3');
    expect(listUrl.searchParams.get('body[fmt]')).toBe('html');
    expect(listUrl.searchParams.has('formats')).toBe(false);
    const detailUrl = fetchMock.mock.calls[1]?.[0] as URL;
    expect(detailUrl.pathname).toBe('/api/v1/blog/hello');
    expect(detailUrl.searchParams.get('body[fmt]')).toBe('html');
    expect(detailUrl.searchParams.get('note[fmt]')).toBe('text');
  });

  it('sends in as {field}[in] with comma-separated ids', async () => {
    const fetchMock = vi.fn().mockImplementation(async () => jsonResponse({ items: [], total: 0 }));
    const client = createClient({ serviceDomain: 'acme', apiKey: 'pk_test', fetch: fetchMock });
    await client.getList({ endpoint: 'posts', queries: { in: { categories: ['a', 'b'], author: ['c'] } } });
    const url = fetchMock.mock.calls[0]?.[0] as URL;
    expect(url.searchParams.get('categories[in]')).toBe('a,b');
    expect(url.searchParams.get('author[in]')).toBe('c');
    expect(url.searchParams.has('in')).toBe(false);
  });

  it('encodes the endpoint and slug as path segments', async () => {
    const fetchMock = vi.fn().mockImplementation(async () => jsonResponse({}));
    const client = createClient({ serviceDomain: 'acme', apiKey: 'pk_test', fetch: fetchMock });

    await client.getListDetail({ endpoint: 'blog', slug: '../admin?x=1' });

    const url = fetchMock.mock.calls[0]?.[0] as URL;
    expect(url.pathname).toBe('/api/v1/blog/..%2Fadmin%3Fx%3D1');
    expect(url.search).toBe('');
  });

  it('rejects content requests without an apiKey', async () => {
    const fetchMock = vi.fn();
    const client = createClient({ serviceDomain: 'acme', fetch: fetchMock });

    await expect(client.getList({ endpoint: 'blog' })).rejects.toThrow(/apiKey/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('submitForm posts { data, honeypot } as JSON without the API key and returns { id, createdAt }', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ id: '01J', createdAt: '2026-11-17T00:00:00.000Z' }, 201));
    const client = createClient({ serviceDomain: 'acme', apiKey: 'pk_test', fetch: fetchMock });

    const result = await client.submitForm({ slug: 'contact', data: { name: 'A' }, honeypot: '' });

    const [url, init] = fetchMock.mock.calls[0] as [URL, RequestInit];
    expect(url.toString()).toBe('https://acme-cms.minano-cms.net/api/v1/forms/contact/submissions');
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>)['X-API-KEY']).toBeUndefined();
    expect(JSON.parse(init.body as string)).toEqual({ data: { name: 'A' }, honeypot: '' });
    expect(result).toEqual({ id: '01J', createdAt: '2026-11-17T00:00:00.000Z' });
  });

  it('submitForm surfaces VALIDATION_ERROR details', async () => {
    const details = { fieldErrors: { email: ['invalid'] } };
    const fetchMock = vi
      .fn()
      .mockResolvedValue(jsonResponse({ error: { code: 'VALIDATION_ERROR', message: 'validation failed', details } }, 400));
    const client = createClient({ serviceDomain: 'acme', fetch: fetchMock });

    const error: MinanoCmsApiError = await client.submitForm({ slug: 'contact', data: {} }).catch((e) => e);
    expect(error.code).toBe('VALIDATION_ERROR');
    expect(error.details).toEqual(details);
    expect(JSON.parse((fetchMock.mock.calls[0]?.[1] as RequestInit).body as string)).toEqual({ data: {} });
  });

  it('throws synchronously if fetch is unavailable and none is provided', () => {
    const originalFetch = globalThis.fetch;
    // @ts-expect-error simulate an environment without global fetch
    delete globalThis.fetch;
    try {
      expect(() => createClient({ serviceDomain: 'acme', apiKey: 'pk_test' })).toThrow(/fetch/i);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
