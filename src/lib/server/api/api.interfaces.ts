import type {
	ApiContentFormat,
	ApiPostSortField,
	ApiSortField,
	ApiSortOrder
} from '../../constants/api';
import type { CardFieldKind } from '../../constants/cards';
import type { MediaVariant } from '../../constants/media';
import type { CardFieldDefinition, CardValue } from '../../modules/interfaces/cards.interfaces';
import type { PublicLanguage } from '../../modules/interfaces/public.interfaces';
import type { DatabaseExecutor } from '../db';
import type { ApiKeyContext } from './api-keys.interfaces';

export interface ApiRequestContext {
	db: DatabaseExecutor;
	origin: string;
	key: ApiKeyContext;
	publicSiteEnabled: boolean;
	defaultLanguage: string | null;
	languages: PublicLanguage[];
}

export interface ApiMediaVariant {
	url: string;
	width: number;
	height: number;
}

export interface ApiMedia {
	id: string;
	width: number;
	height: number;
	alt: Record<string, string>;
	variants: Record<MediaVariant, ApiMediaVariant>;
}

export interface ApiTag {
	id: string;
	name: string;
	slug: string;
}

export interface ApiCategoryTranslation {
	language: string;
	name: string;
	slug: string;
}

export interface ApiCategory {
	id: string;
	translations: ApiCategoryTranslation[];
}

export interface ApiSeries {
	id: string;
	translations: ApiCategoryTranslation[];
}

export interface ApiSeriesMembership {
	id: string;
	position: number | null;
}

export interface ApiAuthor {
	id: string;
	name: string;
	bio: string;
	avatar: ApiMedia | null;
}

export interface ApiTranslation {
	id: string;
	language: string;
	slug: string;
	previous_slugs: string[];
	url: string | null;
	title: string;
	excerpt: string;
	meta_title: string | null;
	meta_description: string | null;
	og_image: ApiMedia | null;
	tags: ApiTag[];
	reading_time_minutes: number;
	published_at: string | null;
	updated_at: string;
	content_html?: string;
	content_json?: unknown;
}

export interface ApiPost {
	id: string;
	author: ApiAuthor;
	category: ApiCategory | null;
	series: ApiSeriesMembership | null;
	cover: ApiMedia | null;
	published_at: string | null;
	updated_at: string;
	translations: ApiTranslation[];
}

export type ApiPageTranslation = Omit<ApiTranslation, 'tags'>;

export interface ApiPage {
	id: string;
	cover: ApiMedia | null;
	menu_order: number | null;
	published_at: string | null;
	updated_at: string;
	translations: ApiPageTranslation[];
}

export interface ApiPageFilters {
	languages: string[] | null;
	fallback: boolean;
	menuOnly: boolean;
	page: number;
	perPage: number;
	contentFormat: ApiContentFormat;
}

export interface ApiListMeta {
	page: number;
	per_page: number;
	total: number;
	total_pages: number;
}

export interface ApiList<TItem> {
	data: TItem[];
	meta: ApiListMeta;
}

export interface ApiItem<TItem> {
	data: TItem;
}

export interface ApiResult<TBody> {
	body: TBody;
	lastModified: Date | null;
}

export interface ApiPostFilters {
	languages: string[] | null;
	fallback: boolean;
	categoryId: string | null;
	seriesId: string | null;
	tagId: string | null;
	authorId: string | null;
	search: string | null;
	publishedFrom: Date | null;
	publishedTo: Date | null;
	sort: ApiPostSortField;
	order: ApiSortOrder;
	page: number;
	perPage: number;
	contentFormat: ApiContentFormat;
}

export interface ApiLanguage {
	code: string;
	name: string;
	native_name: string;
	is_default: boolean;
}

export interface ApiTagSummary extends ApiTag {
	language: string;
	post_count: number;
}

export interface TranslationCandidate {
	translationId: string;
	postId: string;
	languageCode: string;
	publishedAt: Date | null;
	revisedAt: Date;
}

export interface ApiCardField {
	key: string;
	label: string;
	kind: CardFieldKind;
	required: boolean;
	translatable: boolean;
	options: string[];
	currency: string | null;
}

export interface ApiCardTypeSummary {
	id: string;
	key: string;
	name: string;
}

export interface ApiCardType extends ApiCardTypeSummary {
	fields: ApiCardField[];
	updated_at: string;
}

export interface ApiCardTranslation {
	id: string;
	language: string;
	slug: string;
	previous_slugs: string[];
	title: string;
	excerpt: string;
	meta_title: string | null;
	meta_description: string | null;
	og_image: ApiMedia | null;
	tags: ApiTag[];
	values: Record<string, string | null>;
	published_at: string | null;
	updated_at: string;
	content_html?: string;
	content_json?: unknown;
}

export interface ApiCard {
	id: string;
	type: ApiCardTypeSummary;
	category: ApiCategory | null;
	cover: ApiMedia | null;
	gallery: ApiMedia[];
	values: Record<string, CardValue | null>;
	published_at: string | null;
	updated_at: string;
	translations: ApiCardTranslation[];
}

export interface ApiCardFieldFilter {
	values: string[];
	min: string | null;
	max: string | null;
}

export type ApiCardSort =
	{ by: 'date'; field: ApiSortField } | { by: 'field'; field: CardFieldDefinition };

export interface ApiCardFilters {
	languages: string[] | null;
	fallback: boolean;
	typeKey: string | null;
	categoryId: string | null;
	tagId: string | null;
	search: string | null;
	publishedFrom: Date | null;
	publishedTo: Date | null;
	fields: Record<string, ApiCardFieldFilter>;
	sort: string;
	order: ApiSortOrder;
	page: number;
	perPage: number;
	contentFormat: ApiContentFormat;
}

export interface ApiCardTypeRecord {
	id: string;
	key: string;
	name: string;
	fields: CardFieldDefinition[];
	updatedAt: Date;
}
