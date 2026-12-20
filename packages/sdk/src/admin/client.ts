import { toApiError } from '../errors.js';
import type {
  MinanoCmsAdminEntry,
  MinanoCmsAdminList,
  MinanoCmsAdminMedia,
  MinanoCmsContentType,
  MinanoCmsListEntriesQuery,
  MinanoCmsListMediaQuery,
  MinanoCmsPublishOptions,
} from './types.js';

export const DEFAULT_ADMIN_API_URL = 'https://api.minano-cms.net';

export interface CreateAdminClientParams {
  /** Secret API key (`sk_...`), sent as `Authorization: Bearer`. Never ship it to a browser. */
  apiKey: string;
  /** Override the admin API origin (defaults to `https://api.minano-cms.net`). */
  baseUrl?: string;
  /** Custom fetch implementation, for environments without a global `fetch`. */
  fetch?: typeof fetch;
}

export interface UploadMediaParams {
  /** File contents. In Node.js: `new Blob([await readFile(path)])`. */
  file: Blob;
  /** File name (1–255 chars). The format is detected from the contents. */
  filename: string;
}

export interface MinanoCmsAdminClient {
  contentTypes: {
    list(): Promise<MinanoCmsAdminList<MinanoCmsContentType>>;
    get(slug: string): Promise<MinanoCmsContentType>;
  };
  entries: {
    list<T = Record<string, unknown>>(
      type: string,
      query?: MinanoCmsListEntriesQuery,
    ): Promise<MinanoCmsAdminList<MinanoCmsAdminEntry<T>>>;
    get<T = Record<string, unknown>>(type: string, id: string): Promise<MinanoCmsAdminEntry<T>>;
    /** Creates a draft. `slug` is generated from the content type's template when omitted. */
    create<T = Record<string, unknown>>(
      type: string,
      body: { slug?: string; data: Record<string, unknown> },
    ): Promise<MinanoCmsAdminEntry<T>>;
    /** Updates the entry directly, even while it is published. */
    update<T = Record<string, unknown>>(
      type: string,
      id: string,
      body: { slug?: string; data?: Record<string, unknown> },
    ): Promise<MinanoCmsAdminEntry<T>>;
    /** Saves unpublished changes to a published entry (applied on the next publish); updates drafts directly. */
    saveDraft<T = Record<string, unknown>>(
      type: string,
      id: string,
      body: { slug: string; data: Record<string, unknown> },
    ): Promise<MinanoCmsAdminEntry<T>>;
    discardDraft<T = Record<string, unknown>>(type: string, id: string): Promise<MinanoCmsAdminEntry<T>>;
    /**
     * Publishes now, or schedules when `scheduledAt` is given (at least 1 minute and at most 1 year ahead).
     * `publishedAt` publishes now with that publish time (past dates only).
     */
    publish<T = Record<string, unknown>>(
      type: string,
      id: string,
      options?: MinanoCmsPublishOptions,
    ): Promise<MinanoCmsAdminEntry<T>>;
    /** Back to draft (also cancels a schedule). */
    unpublish<T = Record<string, unknown>>(type: string, id: string): Promise<MinanoCmsAdminEntry<T>>;
    delete(type: string, id: string): Promise<void>;
  };
  media: {
    list(query?: MinanoCmsListMediaQuery): Promise<MinanoCmsAdminList<MinanoCmsAdminMedia>>;
    get(id: string): Promise<MinanoCmsAdminMedia>;
    upload(params: UploadMediaParams): Promise<MinanoCmsAdminMedia>;
    delete(id: string): Promise<void>;
  };
}

type Query = Record<string, string | number | boolean | undefined>;

export function createAdminClient(params: CreateAdminClientParams): MinanoCmsAdminClient {
  if (!params.apiKey) {
    throw new Error('`apiKey` (secret, sk_...) is required. Pass it to createAdminClient.');
  }
  const baseUrl = (params.baseUrl ?? DEFAULT_ADMIN_API_URL).replace(/\/$/, '');
  const fetchImpl = params.fetch ?? globalThis.fetch;
  if (!fetchImpl) {
    throw new Error(
      '`fetch` is not available in this environment. Pass the `fetch` option to createAdminClient explicitly.',
    );
  }
  const authorization = `Bearer ${params.apiKey}`;

  function buildUrl(segments: string[], query?: Query): URL {
    const url = new URL(`${baseUrl}/v1/${segments.map(encodeURIComponent).join('/')}`);
    for (const [key, value] of Object.entries(query ?? {})) {
      if (value !== undefined) url.searchParams.set(key, String(value));
    }
    return url;
  }

  async function request<T>(
    method: string,
    segments: string[],
    options: { query?: Query; json?: unknown; body?: Blob; contentType?: string } = {},
  ): Promise<T> {
    const headers: Record<string, string> = { Authorization: authorization };
    let body: BodyInit | undefined;
    if (options.json !== undefined) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(options.json);
    } else if (options.body) {
      headers['Content-Type'] = options.contentType || 'application/octet-stream';
      body = options.body;
    }
    const res = await fetchImpl(buildUrl(segments, options.query), {
      method,
      headers,
      ...(body === undefined ? {} : { body }),
    });
    if (!res.ok) throw await toApiError(res);
    if (res.status === 204) return undefined as T;
    return (await res.json()) as T;
  }

  const entry = (type: string, id: string, ...rest: string[]) => ['content-types', type, 'entries', id, ...rest];

  return {
    contentTypes: {
      list: () => request('GET', ['content-types']),
      get: (slug) => request('GET', ['content-types', slug]),
    },
    entries: {
      list: (type, query) => request('GET', ['content-types', type, 'entries'], { query: { ...query } }),
      get: (type, id) => request('GET', entry(type, id)),
      create: (type, body) => request('POST', ['content-types', type, 'entries'], { json: body }),
      update: (type, id, body) => request('PATCH', entry(type, id), { json: body }),
      saveDraft: (type, id, body) => request('PUT', entry(type, id, 'draft'), { json: body }),
      discardDraft: (type, id) => request('DELETE', entry(type, id, 'draft')),
      publish: (type, id, options) => {
        const toIso = (value: Date | string) => (value instanceof Date ? value.toISOString() : value);
        const json = {
          ...(options?.scheduledAt === undefined ? {} : { scheduledAt: toIso(options.scheduledAt) }),
          ...(options?.publishedAt === undefined ? {} : { publishedAt: toIso(options.publishedAt) }),
        };
        return request('POST', entry(type, id, 'publish'), { json });
      },
      unpublish: (type, id) => request('POST', entry(type, id, 'unpublish'), { json: {} }),
      delete: (type, id) => request('DELETE', entry(type, id)),
    },
    media: {
      list: (query) => request('GET', ['media'], { query: { ...query } }),
      get: (id) => request('GET', ['media', id]),
      upload: ({ file, filename }) =>
        request('POST', ['media', 'upload'], { query: { filename }, body: file, contentType: file.type }),
      delete: (id) => request('DELETE', ['media', id]),
    },
  };
}
