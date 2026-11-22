/** Field type of a content type. */
export type MinanoCmsFieldType =
  | 'text'
  | 'textarea'
  | 'markdown'
  | 'number'
  | 'boolean'
  | 'date'
  | 'image'
  | 'file'
  | 'select'
  | 'array'
  | 'field_group';

/** Field definition of a content type. Extra keys depend on the type (`options` for select, `fieldGroupId` for field_group, ...). */
export interface MinanoCmsFieldDef {
  key: string;
  label: string;
  type: MinanoCmsFieldType;
  required?: boolean;
  [extra: string]: unknown;
}

export interface MinanoCmsContentType {
  id: string;
  slug: string;
  name: string;
  fields: MinanoCmsFieldDef[];
  listViewColumns: string[];
  slugGeneration: { template: string; sourceFieldKey?: string };
  createdAt: string;
  updatedAt: string;
}

export type MinanoCmsEntryStatus = 'draft' | 'scheduled' | 'published';

/** Who created / updated / published an entry. */
export type MinanoCmsActor = { type: 'user' | 'api_key'; id: string; name: string | null } | null;

/** An entry as returned by the admin API (any status, including unpublished changes). */
export interface MinanoCmsAdminEntry<T = Record<string, unknown>> {
  id: string;
  slug: string;
  status: MinanoCmsEntryStatus;
  /** Field values (the published content for published entries). */
  data: T;
  /** Scheduled publish time (ISO 8601), only while `scheduled`. */
  scheduledAt: string | null;
  /** First publish time (ISO 8601). */
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
  createdBy: MinanoCmsActor;
  updatedBy: MinanoCmsActor;
  publishedBy: MinanoCmsActor;
  /** Unpublished changes saved with `saveDraft`, or null. */
  draft: { slug: string; data: Record<string, unknown>; updatedAt: string } | null;
}

export interface MinanoCmsListEntriesQuery {
  /** 1–100. Defaults to 20. */
  limit?: number | undefined;
  offset?: number | undefined;
  /** Stored status. */
  status?: MinanoCmsEntryStatus | undefined;
  /** Like `status`, but a scheduled entry whose time has passed counts as published. */
  effectiveStatus?: MinanoCmsEntryStatus | undefined;
  /** Only entries with (true) / without (false) unpublished changes. */
  hasDraft?: boolean | undefined;
  /** Partial match on slug and field values (max 100 chars). */
  q?: string | undefined;
  sortField?: 'slug' | 'status' | 'createdAt' | 'updatedAt' | 'publishedAt' | undefined;
  sortDirection?: 'asc' | 'desc' | undefined;
}

export interface MinanoCmsAdminMedia {
  id: string;
  filename: string;
  contentType: string;
  /** Bytes. */
  size: number;
  createdAt: string;
  /** Delivery URL (`https://{tenant}-cms.minano-cms.net/media/...`). */
  url: string;
}

export interface MinanoCmsListMediaQuery {
  limit?: number | undefined;
  offset?: number | undefined;
  /** `image` (including SVG) or `file`. */
  kind?: 'image' | 'file' | undefined;
}

export interface MinanoCmsAdminList<T> {
  items: T[];
  total: number;
}
