import { and, count, desc, eq, inArray, type SQL } from 'drizzle-orm';
import type { z } from 'zod';
import type { ApiDraftContentFormat } from '../../constants/api';
import { MAX_CONTENT_JSON_LENGTH } from '../../constants/content';
import { PANEL_ROUTES } from '../../constants/routes';
import { recordAuditEntry } from '../audit/audit-log';
import { emptyContentDocument } from '../content/content-schema';
import { documentFromHtml, documentFromMarkdown, editableHtml } from '../content/convert-content';
import { categories, contentLanguages, posts } from '../db/schema';
import { kindOf, ofKind } from '../posts/post-kind';
import {
	addTranslation,
	createPost,
	findPost,
	findTranslation,
	isEnabledLanguage,
	listTranslations,
	summarizeTranslations,
	updatePostSettings
} from '../posts/posts';
import type {
	DraftSaveResult,
	PostRecord,
	TranslationDraftInput,
	TranslationDraftView,
	TranslationRecord
} from '../posts/posts.interfaces';
import { loadTranslationEditor, saveTranslationDraft } from '../posts/translation-drafts';
import type { Runtime } from '../runtime.interfaces';
import { ApiError, notFoundError } from './api-errors';
import type { DRAFT_CREATE_BODY, DRAFT_SAVE_BODY } from './api-schemas';
import type {
	ApiDraft,
	ApiDraftSummary,
	ApiDraftTranslation,
	ApiItem,
	ApiList,
	ApiWriteContext
} from './api.interfaces';

type DraftCreateBody = z.output<typeof DRAFT_CREATE_BODY>;

type DraftSaveBody = z.output<typeof DRAFT_SAVE_BODY>;

type DraftFields = Omit<DraftSaveBody, 'version'>;

type SaveFailure = Exclude<DraftSaveResult['status'], 'saved'>;

const INVALID_CONTENT = 'The content is not a valid document.';

const SAVE_FAILURES: Record<SaveFailure, readonly [number, string, string]> = {
	not_found: [404, 'not_found', 'The requested resource does not exist.'],
	conflict: [
		409,
		'conflict',
		'The draft changed since the version you sent. Read it again and repeat the change.'
	],
	invalid_content: [422, 'invalid_content', INVALID_CONTENT],
	content_too_large: [422, 'content_too_large', 'The content is too large.'],
	invalid_slug: [422, 'invalid_slug', 'The slug has no usable characters.'],
	slug_taken: [422, 'slug_taken', 'Another post in this language has this slug.'],
	title_required: [422, 'title_required', 'A draft needs a title.'],
	invalid_media: [422, 'invalid_media', 'The content uses an image that this key may not use.'],
	too_many_tags: [422, 'too_many_tags', 'The draft has too many tags.'],
	tag_too_long: [422, 'tag_too_long', 'A tag is too long.'],
	invalid_card_value: [422, 'invalid_content', INVALID_CONTENT]
};

function saveFailure(status: SaveFailure): ApiError {
	return new ApiError(...SAVE_FAILURES[status]);
}

function invalidContent(): ApiError {
	return new ApiError(422, 'invalid_content', INVALID_CONTENT);
}

function languageAllowed(context: ApiWriteContext, code: string): boolean {
	return context.key.languages === null || context.key.languages.includes(code);
}

function categoryAllowed(context: ApiWriteContext, categoryId: string | null): boolean {
	if (context.key.categories === null) {
		return true;
	}

	return categoryId !== null && context.key.categories.includes(categoryId);
}

function writeLanguage(context: ApiWriteContext, value: string): string {
	const lower = value.toLowerCase();
	const code = context.db
		.select({ code: contentLanguages.code })
		.from(contentLanguages)
		.all()
		.find((row) => row.code.toLowerCase() === lower)?.code;

	if (
		code === undefined ||
		!languageAllowed(context, code) ||
		!isEnabledLanguage(context.db, code)
	) {
		throw new ApiError(
			422,
			'unknown_language',
			`The language "${value}" is not available to this key.`
		);
	}

	return code;
}

function ownPost(context: ApiWriteContext, postId: string): PostRecord {
	const post = findPost(context.db, postId);

	if (
		post === null ||
		post.ownerId !== context.actor.id ||
		kindOf(post) !== 'post' ||
		!categoryAllowed(context, post.categoryId)
	) {
		throw notFoundError();
	}

	return post;
}

function contentJson(fields: DraftFields): string | null {
	const { content } = fields;

	if (content === undefined) {
		return null;
	}

	if (fields.content_format === 'json') {
		if (typeof content === 'string') {
			throw new ApiError(
				400,
				'invalid_body',
				'Invalid value for "content": with the format "json" it is a document object.'
			);
		}

		return JSON.stringify(content);
	}

	if (typeof content !== 'string') {
		throw new ApiError(
			400,
			'invalid_body',
			`Invalid value for "content": with the format "${fields.content_format}" it is a string.`
		);
	}

	if (content.length > MAX_CONTENT_JSON_LENGTH) {
		throw new ApiError(422, 'content_too_large', 'The content is too large.');
	}

	let document: unknown;

	try {
		if (fields.content_format === 'markdown') {
			document = documentFromMarkdown(content);
		} else {
			document = documentFromHtml(content);
		}
	} catch {
		throw invalidContent();
	}

	if (isEmptyDocument(document)) {
		document = emptyContentDocument();
	}

	return JSON.stringify(document);
}

function isEmptyDocument(document: unknown): boolean {
	if (typeof document !== 'object' || document === null || !('content' in document)) {
		return true;
	}

	return !Array.isArray(document.content) || document.content.length === 0;
}

function emptyToNull(value: string): string | null {
	if (value === '') {
		return null;
	}

	return value;
}

function metaValue(sent: string | null | undefined, current: string): string | null {
	if (sent === undefined) {
		return emptyToNull(current);
	}

	if (sent === null) {
		return null;
	}

	return emptyToNull(sent);
}

function draftInput(
	current: TranslationDraftView,
	fields: DraftFields,
	version: number
): TranslationDraftInput {
	return {
		title: fields.title ?? current.title,
		slug: fields.slug ?? current.slug,
		excerpt: fields.excerpt ?? current.excerpt,
		metaTitle: metaValue(fields.meta_title, current.metaTitle),
		metaDescription: metaValue(fields.meta_description, current.metaDescription),
		ogMediaId: current.ogMediaId,
		tags: (fields.tags ?? current.tags).join(', '),
		content: contentJson(fields) ?? current.content,
		cardValues: {},
		version
	};
}

function draftContent(json: string, format: ApiDraftContentFormat): unknown {
	if (format === 'json') {
		return JSON.parse(json);
	}

	return editableHtml(json) ?? '';
}

function translationView(
	runtime: Runtime,
	context: ApiWriteContext,
	postId: string,
	translation: TranslationRecord,
	format: ApiDraftContentFormat
): ApiDraftTranslation {
	const editor = loadTranslationEditor(runtime, context.actor, translation);
	const { draft } = editor;

	return {
		language: translation.languageCode,
		status: translation.status,
		published: translation.liveRevisionId !== null,
		has_pending_changes: editor.hasPendingChanges,
		title: draft.title,
		slug: draft.slug,
		excerpt: draft.excerpt,
		meta_title: emptyToNull(draft.metaTitle),
		meta_description: emptyToNull(draft.metaDescription),
		tags: draft.tags,
		content_format: format,
		content: draftContent(draft.content, format),
		reading_time_minutes: draft.readingTimeMinutes,
		version: draft.version,
		updated_at: draft.updatedAt.toISOString(),
		edit_url: `${context.origin}${PANEL_ROUTES.posts}/${postId}/${translation.languageCode}`
	};
}

function draftView(
	runtime: Runtime,
	context: ApiWriteContext,
	postId: string,
	format: ApiDraftContentFormat
): ApiDraft {
	const post = ownPost(context, postId);

	return {
		id: post.id,
		category: post.categoryId,
		created_at: post.createdAt.toISOString(),
		updated_at: post.updatedAt.toISOString(),
		translations: listTranslations(context.db, [post.id])
			.filter((translation) => languageAllowed(context, translation.languageCode))
			.map((translation) => translationView(runtime, context, post.id, translation, format))
	};
}

function saveOrRefuse(
	runtime: Runtime,
	context: ApiWriteContext,
	postId: string,
	language: string,
	fields: DraftFields,
	sentVersion: number | null
): void {
	const translation = findTranslation(context.db, postId, language);

	if (translation === null) {
		throw notFoundError();
	}

	const current = loadTranslationEditor(runtime, context.actor, translation).draft;
	const result = saveTranslationDraft(
		runtime,
		context.actor,
		postId,
		language,
		draftInput(current, fields, sentVersion ?? current.version),
		'save'
	);

	if (result.status !== 'saved') {
		throw saveFailure(result.status);
	}
}

function recordCreation(
	runtime: Runtime,
	context: ApiWriteContext,
	postId: string,
	language: string,
	created: 'post' | 'translation'
): void {
	recordAuditEntry(context.db, {
		actorType: 'user',
		actorId: context.actor.id,
		action: 'api.draft_created',
		targetType: 'post',
		targetId: postId,
		details: { apiKeyId: context.key.id, language, created }
	});
	runtime.logger.info(
		{ apiKeyId: context.key.id, userId: context.actor.id, postId, language },
		'A draft was created through the API'
	);
}

export function listApiDrafts(
	context: ApiWriteContext,
	page: number,
	perPage: number
): ApiList<ApiDraftSummary> {
	const rules: (SQL | undefined)[] = [eq(posts.ownerId, context.actor.id), ofKind('post')];

	if (context.key.categories !== null) {
		rules.push(inArray(posts.categoryId, context.key.categories));
	}

	const filter = and(...rules);
	const total = context.db.select({ total: count() }).from(posts).where(filter).get()?.total ?? 0;
	const rows = context.db
		.select({ id: posts.id, categoryId: posts.categoryId, updatedAt: posts.updatedAt })
		.from(posts)
		.where(filter)
		.orderBy(desc(posts.updatedAt), desc(posts.id))
		.limit(perPage)
		.offset((page - 1) * perPage)
		.all();
	const translations = listTranslations(
		context.db,
		rows.map((row) => row.id)
	);
	const summaries = summarizeTranslations(context.db, translations);

	return {
		data: rows.map((row) => ({
			id: row.id,
			category: row.categoryId,
			updated_at: row.updatedAt.toISOString(),
			translations: summaries
				.filter(
					(summary, index) =>
						translations[index].postId === row.id &&
						languageAllowed(context, summary.languageCode)
				)
				.map((summary) => ({
					language: summary.languageCode,
					status: summary.status,
					has_pending_changes: summary.hasPendingChanges,
					title: summary.title
				}))
		})),
		meta: { page, per_page: perPage, total, total_pages: Math.ceil(total / perPage) }
	};
}

export function readApiDraft(
	runtime: Runtime,
	context: ApiWriteContext,
	postId: string,
	format: ApiDraftContentFormat
): ApiItem<ApiDraft> {
	return { data: draftView(runtime, context, postId, format) };
}

export function createApiDraft(
	runtime: Runtime,
	context: ApiWriteContext,
	body: DraftCreateBody
): ApiItem<ApiDraft> {
	const { language: requested, category, ...fields } = body;
	const language = writeLanguage(context, requested);
	const categoryId = category ?? null;

	if (!categoryAllowed(context, categoryId)) {
		throw new ApiError(
			422,
			'unknown_category',
			'This key is limited to some categories. Send one of them as "category".'
		);
	}

	if (
		categoryId !== null &&
		context.db
			.select({ id: categories.id })
			.from(categories)
			.where(eq(categories.id, categoryId))
			.get() === undefined
	) {
		throw new ApiError(422, 'unknown_category', 'The category does not exist.');
	}

	const postId = runtime.db.transaction(() => {
		const created = createPost(runtime, context.actor, language);

		if (created.status !== 'created') {
			throw new ApiError(422, 'unknown_language', 'The language is not available.');
		}

		if (
			categoryId !== null &&
			updatePostSettings(runtime, context.actor, created.postId, {
				categoryId,
				coverMediaId: null
			}) !== 'saved'
		) {
			throw new ApiError(422, 'unknown_category', 'The category does not exist.');
		}

		saveOrRefuse(runtime, context, created.postId, language, fields, null);
		recordCreation(runtime, context, created.postId, language, 'post');

		return created.postId;
	});

	return { data: draftView(runtime, context, postId, 'html') };
}

export function saveApiDraft(
	runtime: Runtime,
	context: ApiWriteContext,
	postId: string,
	requestedLanguage: string,
	body: DraftSaveBody
): ApiItem<ApiDraft> {
	const post = ownPost(context, postId);
	const language = writeLanguage(context, requestedLanguage);
	const { version, ...fields } = body;

	runtime.db.transaction(() => {
		if (findTranslation(context.db, post.id, language) !== null) {
			if (version === undefined) {
				throw new ApiError(
					400,
					'version_required',
					'Send the "version" you last read, so that a change made since is not lost.'
				);
			}

			saveOrRefuse(runtime, context, post.id, language, fields, version);

			return;
		}

		if (addTranslation(runtime, context.actor, post.id, language).status !== 'added') {
			throw new ApiError(422, 'unknown_language', 'The language is not available.');
		}

		saveOrRefuse(runtime, context, post.id, language, fields, null);
		recordCreation(runtime, context, post.id, language, 'translation');
	});

	return { data: draftView(runtime, context, postId, 'html') };
}
