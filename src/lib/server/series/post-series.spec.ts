import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
	postEndpoint,
	postsEndpoint,
	relatedPostsEndpoint,
	seriesEndpoint
} from '../api/api-endpoints';
import type { AuthUser } from '../auth/auth';
import { presetCardFields } from '../cards/card-type-presets';
import { createCardType } from '../cards/card-types';
import { createCard, updateCardSettings } from '../cards/cards';
import { createCategory } from '../categories/categories';
import { contentLanguages, postTranslations, posts, user } from '../db/schema';
import { ensureDefaultContentLanguage } from '../languages/languages';
import { createLogger } from '../logging/logger';
import { createPage } from '../pages/pages';
import { addTranslation, findPost, updatePostSettings } from '../posts/posts';
import { findPublicPost } from '../public/public-posts';
import { apiRequest, insertTestApiKey } from '../testing/api';
import { TestCookieJar } from '../testing/cookie-jar';
import { createTestPost, paragraphs, publishTestDraft } from '../testing/posts';
import { createTestRuntime } from '../testing/runtime';
import { hidePost } from '../workflow/moderation';
import { unpublishTranslation } from '../workflow/workflow';
import { createSeries, deleteSeries } from './series';

const PASSWORD = 'Kx7-quiet-harbor-19';

let harness: ReturnType<typeof createTestRuntime>;

let founder: AuthUser;

let author: AuthUser;

let reviewed: AuthUser;

let key: string;

beforeEach(async () => {
	harness = createTestRuntime();
	ensureDefaultContentLanguage(harness.runtime.db, harness.runtime.env, createLogger('silent'));
	harness.runtime.db
		.insert(contentLanguages)
		.values({ code: 'de', name: 'German', nativeName: 'Deutsch', sortOrder: 1 })
		.run();
	await harness.createUser({ email: 'founder@example.com', password: PASSWORD, role: 'founder' });
	await harness.createUser({ email: 'author@example.com', password: PASSWORD, name: 'Ada' });
	await harness.createUser({ email: 'reviewed@example.com', password: PASSWORD, name: 'Rae' });
	harness.runtime.db
		.update(user)
		.set({ canPublishDirectly: true })
		.where(eq(user.email, 'author@example.com'))
		.run();
	founder = (await harness.signIn('founder@example.com', PASSWORD)).actor;
	author = (await harness.signIn('author@example.com', PASSWORD)).actor;
	reviewed = (await harness.signIn('reviewed@example.com', PASSWORD)).actor;
	key = insertTestApiKey(harness.runtime.db, founder.id).key;
});

afterEach(() => {
	harness.dispose();
});

function request() {
	return harness.request(new TestCookieJar());
}

function newSeries(name: string, german: string | null = null): string {
	const input = [{ languageCode: 'en', name, slug: null }];

	if (german !== null) {
		input.push({ languageCode: 'de', name: german, slug: null });
	}

	const result = createSeries(harness.runtime, request(), founder, input);

	if (result.status !== 'saved') {
		throw new Error(`Expected the series to be saved, got ${result.status}`);
	}

	return result.id;
}

function newCategory(name: string): string {
	const result = createCategory(harness.runtime, request(), founder, [
		{ languageCode: 'en', name, slug: null }
	]);

	if (result.status !== 'saved') {
		throw new Error('Expected the category to be saved');
	}

	return result.id;
}

function published(title: string, extra = {}, owner: AuthUser = author): string {
	const postId = createTestPost(harness.runtime, owner);

	expect(
		publishTestDraft(harness.runtime, request(), owner, postId, {
			title,
			content: paragraphs(`${title} body`),
			...extra
		})
	).toMatchObject({ status: 'done' });

	return postId;
}

function join(
	postId: string,
	seriesId: string | null,
	position: number | null,
	owner: AuthUser = author
) {
	const post = findPost(harness.runtime.db, postId);

	return updatePostSettings(harness.runtime, owner, postId, {
		categoryId: post?.categoryId ?? null,
		coverMediaId: null,
		series: { seriesId, position }
	});
}

function categorize(postId: string, categoryId: string, owner: AuthUser = author): void {
	expect(
		updatePostSettings(harness.runtime, owner, postId, { categoryId, coverMediaId: null })
	).toBe('saved');
}

function publishedCard(title: string, tags: string): string {
	const type = createCardType(harness.runtime, request(), founder, {
		key: `type-${crypto.randomUUID().slice(0, 8)}`,
		name: 'Product',
		fields: presetCardFields('product')
	});

	if (type.status !== 'saved') {
		throw new Error('Expected the card type to be created');
	}

	const card = createCard(harness.runtime, founder, type.id, 'en');

	if (card.status !== 'created') {
		throw new Error('Expected the card to be created');
	}

	expect(
		updateCardSettings(harness.runtime, founder, card.postId, {
			values: { price: '10', availability: 'in_stock' },
			galleryMediaIds: []
		})
	).toEqual({ status: 'saved' });
	expect(
		publishTestDraft(harness.runtime, request(), founder, card.postId, {
			title,
			content: paragraphs(`${title} body`),
			tags,
			cardValues: { tagline: title }
		})
	).toMatchObject({ status: 'done' });

	return card.postId;
}

function publishedPage(title: string): string {
	const page = createPage(harness.runtime, founder, 'en');

	if (page.status !== 'created') {
		throw new Error('Expected the page to be created');
	}

	expect(
		publishTestDraft(harness.runtime, request(), founder, page.postId, {
			title,
			content: paragraphs(`${title} body`)
		})
	).toMatchObject({ status: 'done' });

	return page.postId;
}

function publishedOn(postId: string, day: number): void {
	harness.runtime.db
		.update(postTranslations)
		.set({ publishedAt: new Date(Date.UTC(2026, 0, day)) })
		.where(eq(postTranslations.postId, postId))
		.run();
}

async function call(
	endpoint: (runtime: typeof harness.runtime, event: ReturnType<typeof apiRequest>) => Response,
	path: string
) {
	const response = endpoint(harness.runtime, apiRequest(path, key));

	return { status: response.status, body: (await response.json()) as unknown };
}

function related(id: string) {
	return (runtime: typeof harness.runtime, event: ReturnType<typeof apiRequest>) =>
		relatedPostsEndpoint(runtime, event, id);
}

function titlesOf(body: unknown): string[] {
	const { data } = body as { data: { translations: { title: string }[] }[] };

	return data.flatMap((entry) => entry.translations.map((translation) => translation.title));
}

describe('series membership', () => {
	it('puts a post into a series, moves it and takes it out again', () => {
		const seriesId = newSeries('Sailing');
		const postId = published('Knots');
		const { db } = harness.runtime;

		expect(join(postId, seriesId, 2)).toBe('saved');
		expect(findPost(db, postId)).toMatchObject({ seriesId, seriesPosition: 2 });
		expect(
			updatePostSettings(harness.runtime, author, postId, {
				categoryId: null,
				coverMediaId: null
			})
		).toBe('saved');
		expect(findPost(db, postId)).toMatchObject({ seriesId, seriesPosition: 2 });
		expect(join(postId, seriesId, null)).toBe('saved');
		expect(findPost(db, postId)).toMatchObject({ seriesId, seriesPosition: null });
		expect(join(postId, null, 4)).toBe('saved');
		expect(findPost(db, postId)).toMatchObject({ seriesId: null, seriesPosition: null });
	});

	it('refuses a series that does not exist, a page, a card and another owner', () => {
		const seriesId = newSeries('Sailing');
		const postId = published('Knots');
		const page = createPage(harness.runtime, founder, 'en');
		const cardId = publishedCard('Lamp', 'light');
		const { db } = harness.runtime;

		if (page.status !== 'created') {
			throw new Error('Expected the page to be created');
		}

		expect(join(postId, crypto.randomUUID(), 1)).toBe('unknown_series');
		expect(join(page.postId, seriesId, 1, founder)).toBe('unknown_series');
		expect(join(cardId, seriesId, 1, founder)).toBe('unknown_series');
		expect(() => db.update(posts).set({ seriesId }).where(eq(posts.id, cardId)).run()).toThrow(
			/only a post belongs to a series/
		);
		expect(() => join(postId, seriesId, 1, founder)).toThrow(
			expect.objectContaining({ status: 403 })
		);
		expect(() =>
			db.update(posts).set({ seriesId }).where(eq(posts.id, page.postId)).run()
		).toThrow(/only a post belongs to a series/);
		expect(() =>
			db.update(posts).set({ seriesPosition: 3 }).where(eq(posts.id, postId)).run()
		).toThrow(/a part number needs a series/);
		expect(() =>
			db.update(posts).set({ seriesId, seriesPosition: 0 }).where(eq(posts.id, postId)).run()
		).toThrow(/a part number is a positive number/);
	});

	it('locks the series of a live post for an owner whose changes are reviewed', () => {
		const seriesId = newSeries('Sailing');
		const draft = createTestPost(harness.runtime, reviewed);
		const live = published('Knots');

		expect(join(draft, seriesId, 1, reviewed)).toBe('saved');
		harness.runtime.db
			.update(posts)
			.set({ ownerId: reviewed.id })
			.where(eq(posts.id, live))
			.run();
		expect(join(live, seriesId, 2, reviewed)).toBe('locked');
	});

	it('keeps a series that has posts', () => {
		const seriesId = newSeries('Sailing');
		const postId = published('Knots');

		join(postId, seriesId, 1);

		expect(deleteSeries(harness.runtime, request(), founder, seriesId)).toBe('in_use');
		join(postId, null, null);
		expect(deleteSeries(harness.runtime, request(), founder, seriesId)).toBe('deleted');
	});
});

describe('series on the public site', () => {
	it('numbers the parts a reader can see, in their order', () => {
		const seriesId = newSeries('Sailing', 'Segeln');
		const third = published('Third');
		const first = published('First');
		const unnumbered = published('Unnumbered');
		const hidden = published('Hidden');
		const withdrawn = published('Withdrawn');
		const draft = createTestPost(harness.runtime, author);
		const { db } = harness.runtime;

		join(third, seriesId, 3);
		join(first, seriesId, 1);
		join(unnumbered, seriesId, null);
		join(hidden, seriesId, 2);
		join(withdrawn, seriesId, 2);
		join(draft, seriesId, 2);
		hidePost(harness.runtime, request(), founder, hidden, 'Wrong');
		unpublishTranslation(harness.runtime, request(), author, withdrawn, 'en');

		expect(findPublicPost(db, 'en', 'third')?.series).toEqual({
			name: 'Sailing',
			position: 2,
			total: 3,
			parts: [
				{ slug: 'first', title: 'First', current: false },
				{ slug: 'third', title: 'Third', current: true },
				{ slug: 'unnumbered', title: 'Unnumbered', current: false }
			],
			previous: { slug: 'first', title: 'First', current: false },
			next: { slug: 'unnumbered', title: 'Unnumbered', current: false }
		});
		expect(findPublicPost(db, 'en', 'first')?.series).toMatchObject({
			position: 1,
			previous: null,
			next: { slug: 'third' }
		});
	});

	it('counts only the parts of the language and hides a series with one part', () => {
		const seriesId = newSeries('Sailing', 'Segeln');
		const first = published('First');
		const second = published('Second');
		const { db } = harness.runtime;

		join(first, seriesId, 1);
		join(second, seriesId, 2);
		expect(addTranslation(harness.runtime, author, first, 'de')).toMatchObject({
			status: 'added'
		});
		expect(
			publishTestDraft(
				harness.runtime,
				request(),
				author,
				first,
				{ title: 'Erstens', content: paragraphs('Text') },
				'de'
			)
		).toMatchObject({ status: 'done' });

		expect(findPublicPost(db, 'en', 'first')?.series).toMatchObject({ total: 2 });
		expect(findPublicPost(db, 'de', 'erstens')?.series).toBeNull();

		expect(addTranslation(harness.runtime, author, second, 'de')).toMatchObject({
			status: 'added'
		});
		expect(
			publishTestDraft(
				harness.runtime,
				request(),
				author,
				second,
				{ title: 'Zweitens', content: paragraphs('Text') },
				'de'
			)
		).toMatchObject({ status: 'done' });
		expect(findPublicPost(db, 'de', 'zweitens')?.series).toMatchObject({
			name: 'Segeln',
			position: 2,
			total: 2
		});
	});
});

describe('related posts', () => {
	it('ranks posts by shared tags and category and leaves the others out', () => {
		const category = newCategory('Boats');
		const main = published('Main', { tags: 'wind, rope, sea' });
		const twoTags = published('Two tags', { tags: 'wind, rope' });
		const oneTagAndCategory = published('One tag and category', { tags: 'sea' });
		const categoryOnly = published('Category only');
		const hidden = published('Hidden', { tags: 'wind, rope, sea' });

		published('Unrelated', { tags: 'cooking' });
		categorize(main, category);
		categorize(oneTagAndCategory, category);
		categorize(categoryOnly, category);
		hidePost(harness.runtime, request(), founder, hidden, 'Wrong');

		const { db } = harness.runtime;

		expect(findPublicPost(db, 'en', 'main')?.related.map((post) => post.title)).toEqual([
			'Two tags',
			'One tag and category',
			'Category only'
		]);
		expect(findPublicPost(db, 'en', 'unrelated')?.related).toEqual([]);
		expect(twoTags).not.toBe(main);
	});

	it('shows at most three and prefers the newest among equals', () => {
		published('Main', { tags: 'wind' });
		publishedOn(published('Oldest', { tags: 'wind' }), 1);
		publishedOn(published('Newest', { tags: 'wind' }), 9);
		publishedOn(published('Middle', { tags: 'wind' }), 5);
		publishedOn(published('Second', { tags: 'wind' }), 7);

		expect(
			findPublicPost(harness.runtime.db, 'en', 'main')?.related.map((post) => post.title)
		).toEqual(['Newest', 'Second', 'Middle']);
	});

	it('relates posts to posts only', async () => {
		const boats = newCategory('Boats');
		const main = published('Main', { tags: 'wind' });
		const cardId = publishedCard('Sail', 'wind');
		const pageId = publishedPage('About sailing');

		categorize(main, boats);
		categorize(cardId, boats, founder);

		expect(findPublicPost(harness.runtime.db, 'en', 'main')?.related).toEqual([]);
		expect(findPublicPost(harness.runtime.db, 'en', 'about-sailing')).toMatchObject({
			series: null,
			related: []
		});
		expect((await call(related(main), `/posts/${main}/related?lang=en`)).body).toMatchObject({
			data: []
		});
		expect((await call(related(cardId), `/posts/${cardId}/related?lang=en`)).status).toBe(404);
		expect((await call(related(pageId), `/posts/${pageId}/related?lang=en`)).status).toBe(404);
	});
});

describe('series and related posts in the API', () => {
	it('tells the series of a post, filters by it and lists the series in use', async () => {
		const sailing = newSeries('Sailing', 'Segeln');
		const postId = published('Knots');

		newSeries('Empty');
		published('Alone');
		join(postId, sailing, 2);

		const one = await call(
			(runtime, event) => postEndpoint(runtime, event, postId),
			`/posts/${postId}`
		);

		expect(one.body).toMatchObject({ data: { series: { id: sailing, position: 2 } } });
		expect(titlesOf((await call(postsEndpoint, `/posts?series=${sailing}`)).body)).toEqual([
			'Knots'
		]);
		expect((await call(postsEndpoint, '/posts?series=nope')).status).toBe(400);
		expect((await call(seriesEndpoint, '/series')).body).toEqual({
			data: [
				{
					id: sailing,
					translations: [
						{ language: 'en', name: 'Sailing', slug: 'sailing' },
						{ language: 'de', name: 'Segeln', slug: 'segeln' }
					]
				}
			],
			meta: { page: 1, per_page: 20, total: 1, total_pages: 1 }
		});
	});

	it('serves related posts within the scope of the key', async () => {
		const boats = newCategory('Boats');
		const other = newCategory('Other');
		const main = published('Main', { tags: 'wind' });
		const inScope = published('In scope', { tags: 'wind' });
		const outOfScope = published('Out of scope', { tags: 'wind' });
		const hidden = published('Hidden', { tags: 'wind' });

		categorize(main, boats);
		categorize(inScope, boats);
		categorize(outOfScope, other);
		hidePost(harness.runtime, request(), founder, hidden, 'Wrong');

		expect(
			titlesOf((await call(related(main), `/posts/${main}/related?lang=en`)).body).sort()
		).toEqual(['In scope', 'Out of scope']);
		expect((await call(related(main), `/posts/${main}/related`)).status).toBe(400);
		expect((await call(related(main), `/posts/${main}/related?lang=en&limit=11`)).status).toBe(
			400
		);
		expect((await call(related(hidden), `/posts/${hidden}/related?lang=en`)).status).toBe(404);
		expect((await call(related(main), `/posts/${main}/related?lang=de`)).status).toBe(404);

		key = insertTestApiKey(harness.runtime.db, founder.id, { categories: [boats] }).key;

		expect(
			titlesOf((await call(related(main), `/posts/${main}/related?lang=en`)).body)
		).toEqual(['In scope']);
		expect(
			(await call(related(outOfScope), `/posts/${outOfScope}/related?lang=en`)).status
		).toBe(404);

		const sailing = newSeries('Sailing');

		join(outOfScope, sailing, 1);
		expect((await call(seriesEndpoint, '/series')).body).toMatchObject({ meta: { total: 0 } });
	});
});
