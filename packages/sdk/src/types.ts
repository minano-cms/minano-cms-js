/** Delivery info of an image or a file referenced by an entry. */
export interface MinanoCmsMedia {
  id: string;
  src: string;
  /** File fields only. */
  filename?: string;
  /** File fields only. */
  contentType?: string;
  /** File fields only. Bytes. */
  size?: number;
}

/** A published entry as returned by GET /api/v1/:type and /api/v1/:type/:slug. */
export interface MinanoCmsEntry<T> {
  id: string;
  slug: string;
  /** Effective publish time (ISO 8601). Scheduled entries appear once their time has passed. */
  publishedAt: string;
  data: T;
  /**
   * Delivery info per image / file field key. `null` when unset or the media was deleted.
   * File fields also include `filename`, `contentType` and `size` (bytes).
   */
  media: Record<string, MinanoCmsMedia | null>;
  /**
   * Referenced item per field_group field key: its id, its data, and delivery info for its image fields.
   * `null` when unset or the item was deleted.
   */
  fieldGroups: Record<
    string,
    {
      id: string;
      data: Record<string, unknown>;
      media: Record<string, MinanoCmsMedia | null>;
    } | null
  >;
}

export interface MinanoCmsListResponse<T> {
  items: Array<MinanoCmsEntry<T>>;
  /** Number of published entries before limit / offset. */
  total: number;
}

/**
 * Output format of a markdown field. `text` (the default) returns the Markdown source,
 * `html` returns sanitized HTML. Sent as `{field}[fmt]=...`; ignored for non-markdown fields.
 */
export type MinanoCmsFieldFormat = 'text' | 'html';

export interface MinanoCmsFormatQueries {
  /** Per markdown field key, e.g. `{ body: 'html' }` → `?body[fmt]=html`. */
  formats?: Record<string, MinanoCmsFieldFormat>;
}

export interface MinanoCmsListQueries extends MinanoCmsFormatQueries {
  /** 1–100. Defaults to 20 on the server. */
  limit?: number;
  /** 0 or more. Defaults to 0. */
  offset?: number;
  /** Defaults to `-publishedAt` (newest first). */
  order?: '-publishedAt' | 'publishedAt';
}

export interface GetListParams {
  /** content type slug, e.g. "blog" */
  endpoint: string;
  queries?: MinanoCmsListQueries;
}

export interface GetListDetailParams {
  /** content type slug, e.g. "blog" */
  endpoint: string;
  /** entry slug */
  slug: string;
  queries?: MinanoCmsFormatQueries;
}

export interface SubmitFormParams {
  /** form slug */
  slug: string;
  /** values per form field key */
  data: Record<string, unknown>;
  /** value of a hidden input that humans leave empty (spam trap). Omit if unused. */
  honeypot?: string;
}

export interface SubmitFormResponse {
  id: string;
  createdAt: string;
}
