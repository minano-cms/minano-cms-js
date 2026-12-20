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
  | 'field_group'
  | 'field_group_list';

/** Field definition of a content type. Extra keys depend on the type (`options` for select, `fieldGroupId` for field_group / field_group_list, ...). */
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
  /** Publish time (ISO 8601): when it was first published, or the `publishedAt` given to `publish`. */
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
  createdBy: MinanoCmsActor;
  updatedBy: MinanoCmsActor;
  publishedBy: MinanoCmsActor;
  /** Unpublished changes saved with `saveDraft`, or null. */
  draft: { slug: string; data: Record<string, unknown>; updatedAt: string } | null;
}

/** `scheduledAt` and `publishedAt` cannot be combined. */
export interface MinanoCmsPublishOptions {
  /** Schedules instead of publishing now (at least 1 minute and at most 1 year ahead). */
  scheduledAt?: Date | string | undefined;
  /**
   * Publishes now with this publish time, e.g. when migrating old posts. Not in the future, not before 1970.
   * On a published entry it replaces the publish time. Strings need a timezone (`Z` or an offset).
   */
  publishedAt?: Date | string | undefined;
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
  /** Displayed width in px. `null` for SVG, files that are not images, and images that could not be measured. */
  width: number | null;
  /** Displayed height in px. `null` in the same cases as `width`. */
  height: number | null;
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
