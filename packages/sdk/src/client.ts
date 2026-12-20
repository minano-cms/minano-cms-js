import { toApiError } from './errors.js';
import type {
  GetListDetailParams,
  GetListParams,
  MinanoCmsEntry,
  MinanoCmsFieldGroups,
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
  getList<T = Record<string, unknown>, G = MinanoCmsFieldGroups>(
    params: GetListParams,
  ): Promise<MinanoCmsListResponse<T, G>>;
  getListDetail<T = Record<string, unknown>, G = MinanoCmsFieldGroups>(
    params: GetListDetailParams,
  ): Promise<MinanoCmsEntry<T, G>>;
  get<T = Record<string, unknown>, G = MinanoCmsFieldGroups>(
    params: GetListParams,
  ): Promise<MinanoCmsListResponse<T, G>>;
  get<T = Record<string, unknown>, G = MinanoCmsFieldGroups>(
    params: GetListDetailParams,
  ): Promise<MinanoCmsEntry<T, G>>;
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
    const { formats, in: references, ...rest } = queries as MinanoCmsListQueries;
    for (const [key, value] of Object.entries(rest) as Array<[string, string | number | undefined]>) {
      if (value !== undefined) url.searchParams.set(key, String(value));
    }
    for (const [field, format] of Object.entries(formats ?? {})) {
      url.searchParams.set(`${field}[fmt]`, format);
    }
    for (const [field, itemIds] of Object.entries(references ?? {})) {
      url.searchParams.set(`${field}[in]`, itemIds.join(','));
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

  async function getList<T, G>(getListParams: GetListParams): Promise<MinanoCmsListResponse<T, G>> {
    const { endpoint, queries } = getListParams;
    const url = buildUrl(`/${encodeURIComponent(endpoint)}`, queries);
    return requestWithKey<MinanoCmsListResponse<T, G>>(url);
  }

  async function getListDetail<T, G>(
    getListDetailParams: GetListDetailParams,
  ): Promise<MinanoCmsEntry<T, G>> {
    const { endpoint, slug, queries } = getListDetailParams;
    const url = buildUrl(`/${encodeURIComponent(endpoint)}/${encodeURIComponent(slug)}`, queries);
    return requestWithKey<MinanoCmsEntry<T, G>>(url);
  }

  function get<T = Record<string, unknown>, G = MinanoCmsFieldGroups>(
    getParams: GetListParams,
  ): Promise<MinanoCmsListResponse<T, G>>;
  function get<T = Record<string, unknown>, G = MinanoCmsFieldGroups>(
    getParams: GetListDetailParams,
  ): Promise<MinanoCmsEntry<T, G>>;
  function get<T, G>(
    getParams: GetListParams | GetListDetailParams,
  ): Promise<MinanoCmsListResponse<T, G> | MinanoCmsEntry<T, G>> {
    if ('slug' in getParams) {
      return getListDetail<T, G>(getParams);
    }
    return getList<T, G>(getParams);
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
