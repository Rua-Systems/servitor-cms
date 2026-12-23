import { count, eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AI_SOURCE_MAX_LENGTH, AI_TRANSLATION_RATE_LIMIT } from '../../constants/ai';
import { POST_TITLE_MAX_LENGTH } from '../../constants/content';
import type { AuthUser } from '../auth/auth';
import { documentFromHtml } from '../content/convert-content';
import { aiSettings, auditLog, contentLanguages, media, postTranslations } from '../db/schema';
import { ensureDefaultContentLanguage } from '../languages/languages';
import { createLogger } from '../logging/logger';
import { addTranslation, findTranslation } from '../posts/posts';
import { loadTranslationEditor } from '../posts/translation-drafts';
import { secretKeys } from '../security/secret-keys';
import { TestCookieJar } from '../testing/cookie-jar';
import { createTestPost, paragraphs, requireTranslation, saveTestDraft } from '../testing/posts';
import { createTestRuntime } from '../testing/runtime';
import { encryptSecret } from '../webhooks/secret-box';
import { aiTranslationOffered, translateIntoNewLanguage } from './translate-draft';
import type { TranslatableFields, TranslationOutcome } from './translator.interfaces';

const PASSWORD = 'Kx7-quiet-harbor-19';

const KEY = 'test-key-that-is-not-a-real-credential-0001';

const ADA_IMAGE = '3f2504e0-4f89-41d3-9a0c-0305e82c3301';

const WREN_IMAGE = '3f2504e0-4f89-41d3-9a0c-0305e82c3302';

const GERMAN: TranslatableFields = {
	title: 'Hafenlichter',
	excerpt: 'Laternen am Kai',
	metaTitle: '',
	metaDescription: 'Ein Abend am Hafen',
	html: '<p>Laternen entlang des Kais</p>'
};

let harness: ReturnType<typeof createTestRuntime>;

let ada: AuthUser;

let wren: AuthUser;

let postId: string;

function translated(fields: Partial<TranslatableFields> = {}): TranslationOutcome {
	return { status: 'translated', fields: { ...GERMAN, ...fields } };
}

function translate(actor: AuthUser = ada, target = 'de', source = 'en') {
	return translateIntoNewLanguage(
		harness.runtime,
		harness.request(new TestCookieJar()),
		actor,
		postId,
		source,
		target
	);
}

function germanDraft() {
	return loadTranslationEditor(
		harness.runtime,
		ada,
		requireTranslation(harness.runtime, postId, 'de')
	).draft;
}

function translationCount(): number {
	return (
		harness.runtime.db
			.select({ total: count() })
			.from(postTranslations)
			.where(eq(postTranslations.postId, postId))
			.get()?.total ?? 0
	);
}

function setAi(values: { enabled?: boolean; apiKeyCiphertext?: string | null }): void {
	harness.runtime.db.update(aiSettings).set(values).where(eq(aiSettings.id, 1)).run();
}

beforeEach(async () => {
	harness = createTestRuntime();

	const { db, env } = harness.runtime;

	ensureDefaultContentLanguage(db, env, createLogger('silent'));
	db.insert(contentLanguages)
		.values([
			{ code: 'de', name: 'German', nativeName: 'Deutsch', sortOrder: 1 },
			{ code: 'fr', name: 'French', nativeName: 'Français', sortOrder: 2, enabled: false }
		])
		.run();
	db.insert(aiSettings)
		.values({
			id: 1,
			enabled: true,
			model: 'claude-opus-5-6',
			apiKeyCiphertext: encryptSecret(KEY, secretKeys(env))
		})
		.run();
	await harness.createUser({ email: 'ada@example.com', password: PASSWORD, name: 'Ada' });
	await harness.createUser({ email: 'wren@example.com', password: PASSWORD, name: 'Wren' });
	ada = (await harness.signIn('ada@example.com', PASSWORD)).actor;
	wren = (await harness.signIn('wren@example.com', PASSWORD)).actor;
	postId = createTestPost(harness.runtime, ada);

	expect(
		saveTestDraft(harness.runtime, ada, postId, {
			title: 'Harbour lights',
			excerpt: 'Lanterns on the quay',
			metaDescription: 'An evening at the harbour',
			content: paragraphs('Lanterns along the quay')
		})
	).toMatchObject({ status: 'saved' });
});

afterEach(() => {
	harness.dispose();
});

describe('translating a draft with AI', () => {
	it('sends the saved draft and adds the answer as a draft in the new language', async () => {
		harness.translations.next = translated();

		expect(await translate()).toEqual({ status: 'translated', languageCode: 'de' });
		expect(harness.translations.requests).toEqual([
			{
				apiKey: KEY,
				model: 'claude-opus-5-6',
				source: { code: 'en', name: 'English' },
				target: { code: 'de', name: 'German' },
				fields: {
					title: 'Harbour lights',
					excerpt: 'Lanterns on the quay',
					metaTitle: '',
					metaDescription: 'An evening at the harbour',
					html: '<p>Lanterns along the quay</p>'
				}
			}
		]);

		const draft = germanDraft();

		expect(draft).toMatchObject({
			title: 'Hafenlichter',
			excerpt: 'Laternen am Kai',
			metaTitle: '',
			metaDescription: 'Ein Abend am Hafen',
			tags: []
		});
		expect(draft.content).toContain('Laternen entlang des Kais');
		expect(requireTranslation(harness.runtime, postId, 'de').status).toBe('draft');
		expect(requireTranslation(harness.runtime, postId, 'en').status).toBe('draft');
	});

	it('records who translated what, without the text', async () => {
		harness.translations.next = translated();
		await translate();

		const entry = harness.runtime.db
			.select()
			.from(auditLog)
			.where(eq(auditLog.action, 'ai.translation_created'))
			.get();

		expect(entry).toMatchObject({
			actorId: ada.id,
			targetId: postId,
			details: { from: 'en', to: 'de', model: 'claude-opus-5-6' }
		});
		expect(JSON.stringify(entry)).not.toContain('Hafenlichter');
		expect(JSON.stringify(entry)).not.toContain(KEY);
	});

	it('is offered only while it is turned on and has a key', () => {
		const post = { cardTypeId: null } as Parameters<typeof aiTranslationOffered>[1];

		expect(aiTranslationOffered(harness.runtime, post)).toBe(true);
		setAi({ enabled: false });
		expect(aiTranslationOffered(harness.runtime, post)).toBe(false);
		setAi({ enabled: true, apiKeyCiphertext: null });
		expect(aiTranslationOffered(harness.runtime, post)).toBe(false);
	});

	it('sends nothing when it is off, the key is unreadable, or the target is not possible', async () => {
		harness.translations.next = translated();

		expect(await translate(ada, 'fr')).toEqual({ status: 'unknown_language' });
		expect(await translate(ada, 'en')).toEqual({ status: 'exists' });
		expect(await translate(ada, 'de', 'de')).toEqual({ status: 'not_found' });
		setAi({ apiKeyCiphertext: 'v2.1.AAAA.BBBB.CCCC' });
		expect(await translate()).toEqual({ status: 'key_unreadable' });
		setAi({ enabled: false });
		expect(await translate()).toEqual({ status: 'unavailable' });
		expect(harness.translations.requests).toHaveLength(0);
		expect(translationCount()).toBe(1);
	});

	it('is refused to someone who may not edit the post', async () => {
		harness.translations.next = translated();

		await expect(translate(wren)).rejects.toThrow();
		expect(harness.translations.requests).toHaveLength(0);
	});

	it('sends nothing for a draft without a title or one that is too long', async () => {
		harness.translations.next = translated();
		saveTestDraft(harness.runtime, ada, postId, {
			content: paragraphs('a'.repeat(AI_SOURCE_MAX_LENGTH))
		});

		expect(await translate()).toEqual({ status: 'source_too_long' });

		const untitled = createTestPost(harness.runtime, ada);

		expect(
			await translateIntoNewLanguage(
				harness.runtime,
				harness.request(new TestCookieJar()),
				ada,
				untitled,
				'en',
				'de'
			)
		).toEqual({ status: 'source_empty' });
		expect(harness.translations.requests).toHaveLength(0);
	});

	it('creates nothing when the provider fails', async () => {
		harness.translations.next = {
			status: 'failed',
			reason: 'invalid_key',
			detail: null
		};

		expect(await translate()).toEqual({
			status: 'failed',
			reason: 'invalid_key',
			detail: null
		});
		expect(findTranslation(harness.runtime.db, postId, 'de')).toBeNull();
	});

	it('creates nothing when the answer does not fit a draft', async () => {
		harness.translations.next = translated({ title: 'x'.repeat(POST_TITLE_MAX_LENGTH + 1) });
		expect(await translate()).toEqual({ status: 'failed', reason: 'bad_output', detail: null });
		harness.translations.next = translated({ title: '   ' });
		expect(await translate()).toEqual({ status: 'failed', reason: 'bad_output', detail: null });
		expect(findTranslation(harness.runtime.db, postId, 'de')).toBeNull();
	});

	it('treats the answer as untrusted HTML', async () => {
		harness.translations.next = translated({
			html: '<p onclick="alert(1)">Kai</p><script>alert(1)</script><img src="https://elsewhere.example/a.png" alt="x"><iframe src="https://elsewhere.example"></iframe>'
		});

		expect(await translate()).toEqual({ status: 'translated', languageCode: 'de' });

		const { content } = germanDraft();

		expect(content).toContain('Kai');
		expect(content).not.toContain('onclick');
		expect(content).not.toContain('script');
		expect(content).not.toContain('elsewhere.example');
	});

	it('keeps the images of the draft and its sharing image', async () => {
		harness.runtime.db
			.insert(media)
			.values([
				{
					id: ADA_IMAGE,
					ownerId: ada.id,
					sourceFormat: 'png',
					width: 3200,
					height: 1600,
					byteSize: 1000
				},
				{
					id: WREN_IMAGE,
					ownerId: wren.id,
					sourceFormat: 'png',
					width: 3200,
					height: 1600,
					byteSize: 1000
				}
			])
			.run();
		expect(
			saveTestDraft(harness.runtime, ada, postId, {
				ogMediaId: ADA_IMAGE,
				content: JSON.stringify(
					documentFromHtml(
						`<p>Lanterns along the quay</p><img src="/media/${ADA_IMAGE}/1600.webp" alt="A boat">`
					)
				)
			})
		).toMatchObject({ status: 'saved' });

		const sourceHtml = () => harness.translations.requests.at(-1)?.fields.html ?? '';

		harness.translations.next = translated({
			html: `<p>Laternen</p><img src="/media/${WREN_IMAGE}/1600.webp" alt="Ein Boot">`
		});
		expect(await translate()).toEqual({ status: 'unusable' });
		expect(findTranslation(harness.runtime.db, postId, 'de')).toBeNull();
		expect(sourceHtml()).toContain(`/media/${ADA_IMAGE}/`);
		expect(sourceHtml()).toContain('alt="A boat"');

		harness.translations.next = translated({
			html: sourceHtml()
				.replace('Lanterns along the quay', 'Laternen')
				.replace('A boat', 'Ein Boot')
		});
		expect(await translate()).toEqual({ status: 'translated', languageCode: 'de' });

		const draft = germanDraft();

		expect(draft.ogMediaId).toBe(ADA_IMAGE);
		expect(draft.content).toContain(ADA_IMAGE);
		expect(draft.content).toContain('Ein Boot');
	});

	it('leaves a translation alone that someone added while the provider was working', async () => {
		harness.runtime.translator.translate = (request) => {
			harness.translations.requests.push(request);
			addTranslation(harness.runtime, ada, postId, 'de');

			return Promise.resolve(translated());
		};

		expect(await translate()).toEqual({ status: 'exists' });
		expect(germanDraft().title).toBe('');
		expect(
			harness.runtime.db
				.select({ total: count() })
				.from(auditLog)
				.where(eq(auditLog.action, 'ai.translation_created'))
				.get()?.total
		).toBe(0);
	});

	it('limits how many translations one person starts in an hour', async () => {
		harness.translations.next = { status: 'failed', reason: 'overloaded', detail: null };

		for (let attempt = 0; attempt < AI_TRANSLATION_RATE_LIMIT.max; attempt += 1) {
			expect(await translate()).toMatchObject({ status: 'failed' });
		}

		expect(await translate()).toEqual({ status: 'too_many' });
		expect(harness.translations.requests).toHaveLength(AI_TRANSLATION_RATE_LIMIT.max);
		harness.advanceClock(AI_TRANSLATION_RATE_LIMIT.windowMs);
		expect(await translate()).toMatchObject({ status: 'failed' });
	});
});
