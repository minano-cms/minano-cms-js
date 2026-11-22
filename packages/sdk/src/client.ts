import { toApiError } from './errors.js';
import type {
  GetListDetailParams,
  GetListParams,
  MinanoCmsEntry,
  MinanoCmsFormatQueries,
  MinanoCmsListQueries,
  MinanoCmsListResponse,
  SubmitFormParams,
  SubmitFormResponse,
} from './types.js';

export interface CreateClientParams {
  /** tenant slug. Requests go to `https://${serviceDomain}-cms.minano-cms.net`. */
  serviceDomain: string;
  /**
   * public_read API key (`pk_...`), sent as the `X-API-KEY` header.
   * Not needed when only `submitForm` is used.
   */
  apiKey?: string;
  /**
   * Advanced: override the full origin instead of building it from `serviceDomain`
   * (e.g. `http://demo-cms.localhost:8788` against a local `wrangler dev`).
   */
  baseUrl?: string;
  /** Custom fetch implementation, for environments without a global `fetch`. */
  fetch?: typeof fetch;
}

export interface MinanoCmsClient {
  getList<T = Record<string, unknown>>(params: GetListParams): Promise<MinanoCmsListResponse<T>>;
  getListDetail<T = Record<string, unknown>>(
    params: GetListDetailParams,
  ): Promise<MinanoCmsEntry<T>>;
  get<T = Record<string, unknown>>(params: GetListParams): Promise<MinanoCmsListResponse<T>>;
  get<T = Record<string, unknown>>(params: GetListDetailParams): Promise<MinanoCmsEntry<T>>;
  /**
   * Sends a form submission (POST /api/v1/forms/:slug/submissions). No API key is used; the server
   * checks the request's `Origin` against the form's allowed domains, so call it from a page on one of them.
   */
  submitForm(params: SubmitFormParams): Promise<SubmitFormResponse>;
}

export function createClient(params: CreateClientParams): MinanoCmsClient {
  const baseUrl = (params.baseUrl ?? `https://${params.serviceDomain}-cms.minano-cms.net`).replace(
    /\/$/,
    '',
  );
  const apiKey = params.apiKey;
  const fetchImpl = params.fetch ?? globalThis.fetch;
  if (!fetchImpl) {
    throw new Error(
      '`fetch` is not available in this environment. Pass the `fetch` option to createClient explicitly.',
    );
  }

  function buildUrl(path: string, queries?: MinanoCmsListQueries | MinanoCmsFormatQueries): URL {
    const url = new URL(`${baseUrl}/api/v1${path}`);
    if (!queries) return url;
    const { formats, ...rest } = queries as MinanoCmsListQueries;
    for (const [key, value] of Object.entries(rest) as Array<[string, string | number | undefined]>) {
      if (value !== undefined) url.searchParams.set(key, String(value));
    }
    for (const [field, format] of Object.entries(formats ?? {})) {
      url.searchParams.set(`${field}[fmt]`, format);
    }
    return url;
  }

  async function request<T>(url: URL, init: RequestInit): Promise<T> {
    const res = await fetchImpl(url, init);
    if (!res.ok) throw await toApiError(res);
    return (await res.json()) as T;
  }

  function requestWithKey<T>(url: URL): Promise<T> {
    if (!apiKey) {
      throw new Error('`apiKey` (public_read, pk_...) is required to fetch content. Pass it to createClient.');
    }
    return request<T>(url, { headers: { 'X-API-KEY': apiKey } });
  }

  async function getList<T>(getListParams: GetListParams): Promise<MinanoCmsListResponse<T>> {
    const { endpoint, queries } = getListParams;
    const url = buildUrl(`/${encodeURIComponent(endpoint)}`, queries);
    return requestWithKey<MinanoCmsListResponse<T>>(url);
  }

  async function getListDetail<T>(
    getListDetailParams: GetListDetailParams,
  ): Promise<MinanoCmsEntry<T>> {
    const { endpoint, slug, queries } = getListDetailParams;
    const url = buildUrl(`/${encodeURIComponent(endpoint)}/${encodeURIComponent(slug)}`, queries);
    return requestWithKey<MinanoCmsEntry<T>>(url);
  }

  function get<T = Record<string, unknown>>(
    getParams: GetListParams,
  ): Promise<MinanoCmsListResponse<T>>;
  function get<T = Record<string, unknown>>(
    getParams: GetListDetailParams,
  ): Promise<MinanoCmsEntry<T>>;
  function get<T>(
    getParams: GetListParams | GetListDetailParams,
  ): Promise<MinanoCmsListResponse<T> | MinanoCmsEntry<T>> {
    if ('slug' in getParams) {
      return getListDetail<T>(getParams);
    }
    return getList<T>(getParams);
  }

  async function submitForm({ slug, data, honeypot }: SubmitFormParams): Promise<SubmitFormResponse> {
    const url = buildUrl(`/forms/${encodeURIComponent(slug)}/submissions`);
    return request<SubmitFormResponse>(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(honeypot === undefined ? { data } : { data, honeypot }),
    });
  }

  return { getList, getListDetail, get, submitForm };
}
