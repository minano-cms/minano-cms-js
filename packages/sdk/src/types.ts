/** Delivery info of an image or a file referenced by an entry. */
export interface MinanoCmsMedia {
  id: string;
  src: string;
  /** Displayed width in px. `null` for SVG, files that are not images, and images that could not be measured. */
  width: number | null;
  /** Displayed height in px. `null` in the same cases as `width`. */
  height: number | null;
  /** File fields only. */
  filename?: string;
  /** File fields only. */
  contentType?: string;
  /** File fields only. Bytes. */
  size?: number;
}

/** An item of a field group referenced by an entry: its id, its data, and delivery info for its image fields. */
export interface MinanoCmsFieldGroupItem {
  id: string;
  data: Record<string, unknown>;
  media: Record<string, MinanoCmsMedia | null>;
}

/** Referenced items per field key, for content types that only have field_group fields. */
export type MinanoCmsFieldGroups = Record<string, MinanoCmsFieldGroupItem | null>;

/**
 * A published entry as returned by GET /api/v1/:type and /api/v1/:type/:slug.
 * Pass `G` when the content type has field_group_list fields, e.g. `{ categories: MinanoCmsFieldGroupItem[] }`.
 */
export interface MinanoCmsEntry<T, G = MinanoCmsFieldGroups> {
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
   * Referenced item per field_group field key. `null` when unset or the item was deleted.
   * For a field_group_list field: an array in the same order as `data` (empty when unset).
   */
  fieldGroups: G;
}

export interface MinanoCmsListResponse<T, G = MinanoCmsFieldGroups> {
  items: Array<MinanoCmsEntry<T, G>>;
  /** Number of published entries before limit / offset. */
  total: number;
}

/**
 * Output format of a markdown field. `text` (the default) returns the Markdown source,
 * `html` returns sanitized HTML, with `width` / `height` on images stored in the CMS.
 * Sent as `{field}[fmt]=...`; ignored for non-markdown fields.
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
  /**
   * Entries that reference any of the given field group items, per field_group / field_group_list field key,
   * e.g. `{ categories: [a, b] }` → `?categories[in]=a,b`. Every key must match.
   */
  in?: Record<string, readonly string[]>;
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
