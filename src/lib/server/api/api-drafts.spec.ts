import { count, eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { API_WRITE_BODY_MAX_LENGTH, API_WRITE_RATE_LIMIT_PER_MINUTE } from '../../constants/api';
import type { AuthUser } from '../auth/auth';
import { createCategory } from '../categories/categories';
import { auditLog, contentLanguages, media, postRevisions, posts, user } from '../db/schema';
import { ensureDefaultContentLanguage } from '../languages/languages';
import { createLogger } from '../logging/logger';
import { createPage } from '../pages/pages';
import { findPublicPost } from '../public/public-posts';
import { apiRequest, apiWriteRequest, insertTestApiKey } from '../testing/api';
import { TestCookieJar } from '../testing/cookie-jar';
import { createTestPost, paragraphs, publishTestDraft, requireTranslation } from '../testing/posts';
import { createTestRuntime, TEST_ORIGIN } from '../testing/runtime';
import {
	createDraftEndpoint,
	draftEndpoint,
	draftsEndpoint,
	postEndpoint,
	postsEndpoint,
	saveDraftEndpoint
} from './api-endpoints';
import type { ApiDraft, ApiDraftSummary, ApiItem, ApiList } from './api.interfaces';

const PASSWORD = 'Kx7-quiet-harbor-19';

const IMAGE_ID = '3f2504e0-4f89-41d3-9a0c-0305e82c3301';

let harness: ReturnType<typeof createTestRuntime>;

let founder: AuthUser;

let ada: AuthUser;

let wren: AuthUser;

let science: string;

let cooking: string;

let keys: Record<'read' | 'ada' | 'adaEnglish' | 'adaScience' | 'wren' | 'founder', string>;

function request() {
	return harness.request(new TestCookieJar());
}

function category(name: string): string {
	const result = createCategory(harness.runtime, request(), founder, [
		{ languageCode: 'en', name, slug: null }
	]);

	if (result.status !== 'saved') {
		throw new Error('Expected the category to be saved');
	}

	return result.id;
}

function create(key: string | null, body: unknown, headers: Record<string, string> = {}) {
	return createDraftEndpoint(
		harness.runtime,
		apiWriteRequest('/drafts', key, 'POST', body, headers)
	);
}

function save(key: string | null, postId: string, language: string, body: unknown) {
	return saveDraftEndpoint(
		harness.runtime,
		apiWriteRequest(`/drafts/${postId}/${language}`, key, 'PUT', body),
		postId,
		language
	);
}

function read(key: string | null, postId: string, query = '') {
	return draftEndpoint(harness.runtime, apiRequest(`/drafts/${postId}${query}`, key), postId);
}

function list(key: string | null, query = '') {
	return draftsEndpoint(harness.runtime, apiRequest(`/drafts${query}`, key));
}

async function draftOf(response: Response): Promise<ApiDraft> {
	const body = (await response.json()) as ApiItem<ApiDraft>;

	return body.data;
}

async function errorCode(response: Response): Promise<string> {
	const body = (await response.json()) as { error: { code: string } };

	return body.error.code;
}

async function created(key: string, body: Record<string, unknown>): Promise<ApiDraft> {
	const response = await create(key, { language: 'en', title: 'A draft', ...body });

	expect(response.status).toBe(201);

	return draftOf(response);
}

function postCount(): number {
	return harness.runtime.db.select({ total: count() }).from(posts).get()?.total ?? 0;
}

function revisionCount(): number {
	return harness.runtime.db.select({ total: count() }).from(postRevisions).get()?.total ?? 0;
}

function publishedPost(title: string, text: string): string {
	const postId = createTestPost(harness.runtime, wren);

	expect(
		publishTestDraft(harness.runtime, request(), wren, postId, {
			title,
			content: paragraphs(text)
		})
	).toMatchObject({ status: 'done' });

	return postId;
}

async function publicState(postId: string, slug: string) {
	const response = postEndpoint(
		harness.runtime,
		apiRequest(`/posts/${postId}`, keys.read),
		postId
	);

	return {
		status: response.status,
		etag: response.headers.get('etag'),
		lastModified: response.headers.get('last-modified'),
		body: await response.text(),
		page: JSON.stringify(findPublicPost(harness.runtime.db, 'en', slug))
	};
}

beforeEach(async () => {
	harness = createTestRuntime();

	const { db } = harness.runtime;

	ensureDefaultContentLanguage(db, harness.runtime.env, createLogger('silent'));
	db.insert(contentLanguages)
		.values([{ code: 'de', name: 'German', nativeName: 'Deutsch', sortOrder: 1 }])
		.run();
	await harness.createUser({ email: 'founder@example.com', password: PASSWORD, role: 'founder' });
	await harness.createUser({ email: 'ada@example.com', password: PASSWORD, name: 'Ada' });
	await harness.createUser({ email: 'wren@example.com', password: PASSWORD, name: 'Wren' });
	db.update(user)
		.set({ canPublishDirectly: true })
		.where(eq(user.email, 'wren@example.com'))
		.run();
	founder = (await harness.signIn('founder@example.com', PASSWORD)).actor;
	ada = (await harness.signIn('ada@example.com', PASSWORD)).actor;
	wren = (await harness.signIn('wren@example.com', PASSWORD)).actor;
	science = category('Science');
	cooking = category('Cooking');
	db.insert(media)
		.values({
			id: IMAGE_ID,
			ownerId: wren.id,
			sourceFormat: 'png',
			width: 3200,
			height: 1600,
			byteSize: 1000
		})
		.run();
	keys = {
		read: insertTestApiKey(db, founder.id).key,
		ada: insertTestApiKey(db, founder.id, { writeUserId: ada.id }).key,
		adaEnglish: insertTestApiKey(db, founder.id, { writeUserId: ada.id, languages: ['en'] })
			.key,
		adaScience: insertTestApiKey(db, founder.id, {
			writeUserId: ada.id,
			categories: [science]
		}).key,
		wren: insertTestApiKey(db, founder.id, { writeUserId: wren.id }).key,
		founder: insertTestApiKey(db, founder.id, { writeUserId: founder.id }).key
	};
});

afterEach(() => {
	harness.dispose();
});

describe('who may write', () => {
	it('refuses a key that can only read, on every draft path', async () => {
		const postId = createTestPost(harness.runtime, founder);
		const before = postCount();
		const responses = [
			list(keys.read),
			read(keys.read, postId),
			await create(keys.read, { language: 'en', title: 'No' }),
			await save(keys.read, postId, 'en', { title: 'No', version: 0 })
		];

		for (const response of responses) {
			expect(response.status).toBe(403);
			expect(await errorCode(response)).toBe('read_only_key');
		}

		expect(postCount()).toBe(before);
	});

	it('refuses a request without a key or with the key in the address', async () => {
		expect((await create(null, { language: 'en', title: 'No' })).status).toBe(401);
		expect(list(null).status).toBe(401);
		expect(
			(
				await createDraftEndpoint(
					harness.runtime,
					apiWriteRequest(`/drafts?key=${keys.ada}`, null, 'POST', {})
				)
			).status
		).toBe(400);
		expect(postCount()).toBe(0);
	});

	it('refuses a key whose user was deactivated', async () => {
		harness.runtime.db
			.update(user)
			.set({ deactivatedAt: new Date() })
			.where(eq(user.id, ada.id))
			.run();

		const response = await create(keys.ada, { language: 'en', title: 'No' });

		expect(response.status).toBe(403);
		expect(await errorCode(response)).toBe('write_user_inactive');
		expect(list(keys.ada).status).toBe(403);
		expect(postCount()).toBe(0);
	});

	it('stops a key after too many writes in a minute', async () => {
		for (let index = 0; index < API_WRITE_RATE_LIMIT_PER_MINUTE; index += 1) {
			expect((await create(keys.ada, { nonsense: true })).status).toBe(400);
		}

		const response = await create(keys.ada, { language: 'en', title: 'One too many' });

		expect(response.status).toBe(429);
		expect(response.headers.get('retry-after')).not.toBeNull();
		expect(postCount()).toBe(0);
		expect(list(keys.ada).status).toBe(200);
	});
});

describe('creating a draft', () => {
	it('stores a draft that belongs to the user of the key and is not public', async () => {
		const response = await create(keys.ada, {
			language: 'en',
			title: 'Sailing at dawn',
			excerpt: 'A short trip',
			tags: ['Boats', 'Morning'],
			meta_description: 'About sailing',
			content: '<h2>Leaving</h2><p>We left the <strong>harbour</strong> early.</p>'
		});

		expect(response.status).toBe(201);
		expect(response.headers.get('cache-control')).toBe('no-store');

		const draft = await draftOf(response);

		expect(response.headers.get('location')).toBe(`${TEST_ORIGIN}/api/v1/drafts/${draft.id}`);
		expect(draft.translations).toHaveLength(1);
		expect(draft.translations[0]).toMatchObject({
			language: 'en',
			status: 'draft',
			published: false,
			title: 'Sailing at dawn',
			slug: 'sailing-at-dawn',
			excerpt: 'A short trip',
			meta_title: null,
			meta_description: 'About sailing',
			tags: ['Boats', 'Morning'],
			content_format: 'html',
			edit_url: `${TEST_ORIGIN}/panel/posts/${draft.id}/en`
		});
		expect(draft.translations[0].content).toContain('<strong>harbour</strong>');
		expect(
			harness.runtime.db
				.select({ ownerId: posts.ownerId })
				.from(posts)
				.where(eq(posts.id, draft.id))
				.get()
		).toEqual({ ownerId: ada.id });
		expect(
			postEndpoint(harness.runtime, apiRequest(`/posts/${draft.id}`, keys.read), draft.id)
				.status
		).toBe(404);
		expect(findPublicPost(harness.runtime.db, 'en', 'sailing-at-dawn')).toBeNull();
		expect(
			harness.runtime.db
				.select({ actorId: auditLog.actorId, targetId: auditLog.targetId })
				.from(auditLog)
				.where(eq(auditLog.action, 'api.draft_created'))
				.all()
		).toEqual([{ actorId: ada.id, targetId: draft.id }]);
	});

	it('only makes a draft for a user who publishes directly', async () => {
		const draft = await created(keys.wren, { title: 'Not yet public' });
		const listed = (await postsEndpoint(
			harness.runtime,
			apiRequest('/posts', keys.read)
		).json()) as ApiList<{ id: string }>;

		expect(draft.translations[0]).toMatchObject({ status: 'draft', published: false });
		expect(listed.data).toEqual([]);
		expect(requireTranslation(harness.runtime, draft.id, 'en').liveRevisionId).toBeNull();
	});

	it('reads Markdown and drops what the editor does not know', async () => {
		const draft = await created(keys.ada, {
			content_format: 'markdown',
			content:
				'## Plan\n\nA **bold** step.\n\n<script>alert(1)</script>\n\n<img src="https://example.com/x.png" onerror="alert(1)">'
		});
		const html = String(draft.translations[0].content);

		expect(html).toContain('<h2>Plan</h2>');
		expect(html).toContain('<strong>bold</strong>');
		expect(html).not.toContain('<script');
		expect(html).not.toContain('onerror');
		expect(html).not.toContain('example.com');
	});

	it('takes a document as JSON and gives it back', async () => {
		const document = JSON.parse(paragraphs('From a script')) as unknown;
		const draft = await created(keys.ada, { content_format: 'json', content: document });
		const response = read(keys.ada, draft.id, '?content=json');
		const again = await draftOf(response);

		expect(again.translations[0].content_format).toBe('json');
		expect(again.translations[0].content).toEqual(document);
	});

	it('leaves nothing behind when the draft is refused', async () => {
		await created(keys.ada, { title: 'First', slug: 'taken' });

		const before = { posts: postCount(), revisions: revisionCount() };
		const taken = await create(keys.ada, { language: 'en', title: 'Second', slug: 'taken' });
		const foreignImage = await create(keys.ada, {
			language: 'en',
			title: 'Third',
			content: `<img src="/media/${IMAGE_ID}/1600.webp" alt="">`
		});

		expect(taken.status).toBe(422);
		expect(await errorCode(taken)).toBe('slug_taken');
		expect(foreignImage.status).toBe(422);
		expect(await errorCode(foreignImage)).toBe('invalid_media');
		expect({ posts: postCount(), revisions: revisionCount() }).toEqual(before);
	});

	it('does not let a founder key use the images of someone else', async () => {
		const response = await create(keys.founder, {
			language: 'en',
			title: 'Borrowed',
			content: `<img src="/media/${IMAGE_ID}/1600.webp" alt="">`
		});

		expect(response.status).toBe(422);
		expect(await errorCode(response)).toBe('invalid_media');
	});

	it('refuses a body it does not understand', async () => {
		const cases: [unknown, Record<string, string>, number, string][] = [
			[{ language: 'en', title: 'A', publish: true }, {}, 400, 'invalid_body'],
			[{ language: 'en', title: 'A', status: 'published' }, {}, 400, 'invalid_body'],
			[{ language: 'en' }, {}, 400, 'invalid_body'],
			[{ language: 'en', title: 'A', tags: ['a, b'] }, {}, 400, 'invalid_body'],
			[{ language: 'en', title: 'A', content: { type: 'doc' } }, {}, 400, 'invalid_body'],
			[
				{ language: 'en', title: 'A', content_format: 'json', content: { type: 'script' } },
				{},
				422,
				'invalid_content'
			],
			['{not json', {}, 400, 'invalid_body'],
			[
				{ language: 'en', title: 'A' },
				{ 'content-type': 'text/plain' },
				415,
				'unsupported_media_type'
			],
			[
				{ language: 'en', title: 'A', content: 'x'.repeat(API_WRITE_BODY_MAX_LENGTH) },
				{},
				413,
				'body_too_large'
			],
			[{ language: 'xx', title: 'A' }, {}, 422, 'unknown_language'],
			[
				{ language: 'en', title: 'A', category: '3f2504e0-4f89-41d3-9a0c-0305e82c3399' },
				{},
				422,
				'unknown_category'
			]
		];

		for (const [body, headers, status, code] of cases) {
			const response = await create(keys.ada, body, headers);

			expect([response.status, await errorCode(response)]).toEqual([status, code]);
		}

		expect(postCount()).toBe(0);
	});
});

describe('what a key can reach', () => {
	it('hides the drafts of other users, also from a founder key', async () => {
		const draft = await created(keys.ada, { title: 'Private' });
		const version = draft.translations[0].version;

		for (const key of [keys.wren, keys.founder]) {
			expect(read(key, draft.id).status).toBe(404);
			expect((await save(key, draft.id, 'en', { title: 'Mine now', version })).status).toBe(
				404
			);
			expect(((await list(key).json()) as ApiList<ApiDraftSummary>).data).toEqual([]);
		}

		expect((await draftOf(read(keys.ada, draft.id))).translations[0].title).toBe('Private');
	});

	it('does not reach pages', async () => {
		const page = createPage(harness.runtime, founder, 'en');

		if (page.status !== 'created') {
			throw new Error('Expected the page to be created');
		}

		expect(read(keys.founder, page.postId).status).toBe(404);
		expect(
			(await save(keys.founder, page.postId, 'en', { title: 'X', version: 0 })).status
		).toBe(404);
		expect(((await list(keys.founder).json()) as ApiList<ApiDraftSummary>).data).toEqual([]);
	});

	it('keeps a key to its languages', async () => {
		const draft = await created(keys.ada, { title: 'Two languages' });

		expect((await save(keys.ada, draft.id, 'de', { title: 'Zwei Sprachen' })).status).toBe(200);

		const limited = await draftOf(read(keys.adaEnglish, draft.id));
		const refused = await save(keys.adaEnglish, draft.id, 'de', { title: 'Nein', version: 0 });
		const created422 = await create(keys.adaEnglish, { language: 'de', title: 'Nein' });

		expect(limited.translations.map((translation) => translation.language)).toEqual(['en']);
		expect([refused.status, await errorCode(refused)]).toEqual([422, 'unknown_language']);
		expect([created422.status, await errorCode(created422)]).toEqual([422, 'unknown_language']);
		expect(
			(await draftOf(read(keys.ada, draft.id))).translations.map(
				(translation) => translation.title
			)
		).toEqual(['Two languages', 'Zwei Sprachen']);
	});

	it('keeps a key to its categories', async () => {
		const loose = await created(keys.ada, { title: 'No category' });
		const other = await created(keys.ada, { title: 'Cooking', category: cooking });
		const without = await create(keys.adaScience, { language: 'en', title: 'A' });
		const outside = await create(keys.adaScience, {
			language: 'en',
			title: 'B',
			category: cooking
		});
		const inside = await created(keys.adaScience, { title: 'Physics', category: science });
		const listed = (await list(keys.adaScience).json()) as ApiList<ApiDraftSummary>;

		expect([without.status, await errorCode(without)]).toEqual([422, 'unknown_category']);
		expect([outside.status, await errorCode(outside)]).toEqual([422, 'unknown_category']);
		expect(inside.category).toBe(science);
		expect(read(keys.adaScience, loose.id).status).toBe(404);
		expect(read(keys.adaScience, other.id).status).toBe(404);
		expect(listed.data.map((entry) => entry.id)).toEqual([inside.id]);
		expect(listed.meta.total).toBe(1);
	});
});

describe('saving a draft', () => {
	it('changes the fields that were sent and keeps the others', async () => {
		const draft = await created(keys.ada, {
			title: 'Before',
			excerpt: 'Kept',
			tags: ['One'],
			content: '<p>Old text</p>'
		});
		const response = await save(keys.ada, draft.id, 'en', {
			title: 'After',
			version: draft.translations[0].version
		});
		const saved = (await draftOf(response)).translations[0];

		expect(response.status).toBe(200);
		expect(saved).toMatchObject({ title: 'After', excerpt: 'Kept', tags: ['One'] });
		expect(saved.content).toContain('Old text');
	});

	it('refuses a save without the version or with an old one', async () => {
		const draft = await created(keys.ada, { title: 'Versioned' });
		const { version } = draft.translations[0];
		const missing = await save(keys.ada, draft.id, 'en', { title: 'No version' });
		const stale = await save(keys.ada, draft.id, 'en', {
			title: 'Stale',
			version: version - 1
		});

		expect([missing.status, await errorCode(missing)]).toEqual([400, 'version_required']);
		expect([stale.status, await errorCode(stale)]).toEqual([409, 'conflict']);
		expect((await draftOf(read(keys.ada, draft.id))).translations[0].title).toBe('Versioned');
	});

	it('adds a language and refuses it without a title', async () => {
		const draft = await created(keys.ada, { title: 'English first' });
		const untitled = await save(keys.ada, draft.id, 'de', { content: '<p>Nur Text</p>' });

		expect([untitled.status, await errorCode(untitled)]).toEqual([422, 'title_required']);
		expect((await draftOf(read(keys.ada, draft.id))).translations).toHaveLength(1);

		const added = await draftOf(
			await save(keys.ada, draft.id, 'de', { title: 'Jetzt auf Deutsch' })
		);

		expect(added.translations.map((translation) => translation.language)).toEqual(['en', 'de']);
		expect(added.translations[1]).toMatchObject({ status: 'draft', published: false });
	});

	it('leaves a published post as it is for readers', async () => {
		const postId = publishedPost('Live title', 'Live text for readers');
		const before = await publicState(postId, 'live-title');
		const draft = await draftOf(read(keys.wren, postId));
		const afterRead = await publicState(postId, 'live-title');
		const response = await save(keys.wren, postId, 'en', {
			title: 'Changed by a key',
			slug: 'changed-by-a-key',
			excerpt: 'New',
			tags: ['New'],
			content: '<p>Text nobody approved</p>',
			version: draft.translations[0].version
		});
		const afterSave = await publicState(postId, 'live-title');
		const translation = requireTranslation(harness.runtime, postId, 'en');

		expect(before.status).toBe(200);
		expect(before.page).toContain('Live text for readers');
		expect(response.status).toBe(200);
		expect((await draftOf(response)).translations[0]).toMatchObject({
			status: 'published',
			published: true,
			title: 'Changed by a key'
		});
		expect(afterRead).toEqual(before);
		expect(afterSave).toEqual(before);
		expect(translation.slug).toBe('live-title');
		expect(translation.status).toBe('published');
		expect(findPublicPost(harness.runtime.db, 'en', 'changed-by-a-key')).toBeNull();
	});
});

describe('listing drafts', () => {
	it('lists the posts of the user of the key, newest change first, in pages', async () => {
		const first = await created(keys.ada, { title: 'First' });
		const second = await created(keys.ada, { title: 'Second' });

		await created(keys.wren, { title: 'Not mine' });
		harness.runtime.db
			.update(posts)
			.set({ updatedAt: new Date(Date.now() + 60_000) })
			.where(eq(posts.id, first.id))
			.run();

		const all = (await list(keys.ada).json()) as ApiList<ApiDraftSummary>;
		const paged = (await list(
			keys.ada,
			'?per_page=1&page=2'
		).json()) as ApiList<ApiDraftSummary>;

		expect(all.data.map((entry) => entry.id)).toEqual([first.id, second.id]);
		expect(all.data[1].translations).toEqual([
			{ language: 'en', status: 'draft', has_pending_changes: false, title: 'Second' }
		]);
		expect(all.meta).toEqual({ page: 1, per_page: 20, total: 2, total_pages: 1 });
		expect(paged.data.map((entry) => entry.id)).toEqual([second.id]);
		expect(list(keys.ada, '?status=draft').status).toBe(400);
	});
});
