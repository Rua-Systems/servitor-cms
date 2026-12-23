import { and, eq } from 'drizzle-orm';
import { AI_SOURCE_MAX_LENGTH, AI_TRANSLATION_RATE_LIMIT } from '../../constants/ai';
import {
	META_DESCRIPTION_MAX_LENGTH,
	META_TITLE_MAX_LENGTH,
	POST_EXCERPT_MAX_LENGTH,
	POST_TITLE_MAX_LENGTH
} from '../../constants/content';
import { recordAuditEntry } from '../audit/audit-log';
import type { AuthUser } from '../auth/auth';
import type { AuthRequest } from '../auth/auth-request.interfaces';
import { documentFromHtml, editableHtml } from '../content/convert-content';
import type { DatabaseExecutor } from '../db';
import { contentLanguages } from '../db/schema';
import { requirePermission } from '../permissions/permissions';
import type { PostRecord } from '../posts/posts.interfaces';
import { addTranslation, findPost, findTranslation, postSubject } from '../posts/posts';
import { loadTranslationEditor, saveTranslationDraft } from '../posts/translation-drafts';
import type { Runtime } from '../runtime.interfaces';
import { aiCredentials, loadAiSettings } from './ai-settings';
import type { AiTranslationRefusal, AiTranslationResult } from './translate-draft.interfaces';
import type { TranslatableFields, TranslationLanguage } from './translator.interfaces';

class Unusable extends Error {
	readonly refusal: AiTranslationRefusal;

	constructor(refusal: AiTranslationRefusal) {
		super(refusal);
		this.refusal = refusal;
	}
}

function enabledLanguage(db: DatabaseExecutor, code: string): TranslationLanguage | null {
	return (
		db
			.select({ code: contentLanguages.code, name: contentLanguages.name })
			.from(contentLanguages)
			.where(and(eq(contentLanguages.code, code), eq(contentLanguages.enabled, true)))
			.get() ?? null
	);
}

function languageOf(db: DatabaseExecutor, code: string): TranslationLanguage {
	return (
		db
			.select({ code: contentLanguages.code, name: contentLanguages.name })
			.from(contentLanguages)
			.where(eq(contentLanguages.code, code))
			.get() ?? { code, name: code }
	);
}

export function aiTranslationOffered(runtime: Runtime, post: PostRecord): boolean {
	const settings = loadAiSettings(runtime.db);

	return settings.enabled && settings.hasKey && post.cardTypeId === null;
}

function trimmed(fields: TranslatableFields): TranslatableFields {
	return {
		title: fields.title.trim(),
		excerpt: fields.excerpt.trim(),
		metaTitle: fields.metaTitle.trim(),
		metaDescription: fields.metaDescription.trim(),
		html: fields.html
	};
}

function fits(fields: TranslatableFields): boolean {
	return (
		fields.title !== '' &&
		fields.title.length <= POST_TITLE_MAX_LENGTH &&
		fields.excerpt.length <= POST_EXCERPT_MAX_LENGTH &&
		fields.metaTitle.length <= META_TITLE_MAX_LENGTH &&
		fields.metaDescription.length <= META_DESCRIPTION_MAX_LENGTH
	);
}

function emptyToNull(value: string): string | null {
	if (value === '') {
		return null;
	}

	return value;
}

function storeTranslation(
	runtime: Runtime,
	actor: AuthUser,
	postId: string,
	languageCode: string,
	fields: TranslatableFields,
	ogMediaId: string | null
): void {
	const added = addTranslation(runtime, actor, postId, languageCode);

	if (added.status !== 'added') {
		throw new Unusable(added.status);
	}

	const translation = findTranslation(runtime.db, postId, languageCode);

	if (translation === null) {
		throw new Unusable('not_found');
	}

	const saved = saveTranslationDraft(
		runtime,
		actor,
		postId,
		languageCode,
		{
			title: fields.title,
			slug: '',
			excerpt: fields.excerpt,
			metaTitle: emptyToNull(fields.metaTitle),
			metaDescription: emptyToNull(fields.metaDescription),
			ogMediaId,
			tags: '',
			content: JSON.stringify(documentFromHtml(fields.html)),
			cardValues: {},
			version: loadTranslationEditor(runtime, actor, translation).draft.version
		},
		'save'
	);

	if (saved.status !== 'saved') {
		throw new Unusable('unusable');
	}
}

export async function translateIntoNewLanguage(
	runtime: Runtime,
	request: AuthRequest,
	actor: AuthUser,
	postId: string,
	sourceCode: string,
	targetCode: string
): Promise<AiTranslationResult> {
	const post = findPost(runtime.db, postId);

	if (post === null) {
		return { status: 'not_found' };
	}

	requirePermission(actor, 'post.edit', postSubject(post));

	if (post.cardTypeId !== null) {
		return { status: 'not_supported' };
	}

	const source = findTranslation(runtime.db, postId, sourceCode);

	if (source === null) {
		return { status: 'not_found' };
	}

	const target = enabledLanguage(runtime.db, targetCode);

	if (target === null) {
		return { status: 'unknown_language' };
	}

	if (findTranslation(runtime.db, postId, target.code) !== null) {
		return { status: 'exists' };
	}

	const credentials = aiCredentials(runtime);

	if (credentials.status === 'disabled') {
		return { status: 'unavailable' };
	}

	if (credentials.status === 'key_unreadable') {
		return { status: 'key_unreadable' };
	}

	const { draft } = loadTranslationEditor(runtime, actor, source);
	const html = editableHtml(draft.content) ?? '';

	if (draft.title.trim() === '') {
		return { status: 'source_empty' };
	}

	if (html.length > AI_SOURCE_MAX_LENGTH) {
		return { status: 'source_too_long' };
	}

	if (
		!runtime.rateLimiter.consume(`ai-translate:${actor.id}`, AI_TRANSLATION_RATE_LIMIT).allowed
	) {
		return { status: 'too_many' };
	}

	const outcome = await runtime.translator.translate({
		apiKey: credentials.apiKey,
		model: credentials.model,
		source: languageOf(runtime.db, sourceCode),
		target,
		fields: {
			title: draft.title,
			excerpt: draft.excerpt,
			metaTitle: draft.metaTitle,
			metaDescription: draft.metaDescription,
			html
		}
	});

	if (outcome.status === 'failed') {
		runtime.logger.warn(
			{ userId: actor.id, postId, reason: outcome.reason, detail: outcome.detail },
			'An AI translation failed'
		);

		return outcome;
	}

	const fields = trimmed(outcome.fields);

	if (!fits(fields)) {
		return { status: 'failed', reason: 'bad_output', detail: null };
	}

	try {
		runtime.db.transaction((tx) => {
			storeTranslation(runtime, actor, postId, target.code, fields, draft.ogMediaId);
			recordAuditEntry(tx, {
				actorType: 'user',
				actorId: actor.id,
				action: 'ai.translation_created',
				targetType: 'post',
				targetId: postId,
				details: { from: sourceCode, to: target.code, model: credentials.model },
				ip: request.ip,
				userAgent: request.userAgent
			});
		});
	} catch (error) {
		if (error instanceof Unusable) {
			return { status: error.refusal };
		}

		throw error;
	}

	runtime.logger.info(
		{ userId: actor.id, postId, from: sourceCode, to: target.code, model: credentials.model },
		'A translation was drafted with AI'
	);

	return { status: 'translated', languageCode: target.code };
}
