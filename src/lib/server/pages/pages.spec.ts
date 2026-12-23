import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { AuthUser } from '../auth/auth';
import {
	pageBySlugEndpoint,
	pageEndpoint,
	pagesEndpoint,
	postBySlugEndpoint,
	postEndpoint,
	postsEndpoint,
	tagsEndpoint
} from '../api/api-endpoints';
import { createCategory } from '../categories/categories';
import { posts, user, webhookDeliveries, webhooks } from '../db/schema';
import { ensureDefaultContentLanguage } from '../languages/languages';
import { createLogger } from '../logging/logger';
import { deletePost, listPosts, updatePostSettings } from '../posts/posts';
import { loadTranslationEditor } from '../posts/translation-drafts';
import {
	findMovedPostSlug,
	findPublicPost,
	findPublicTag,
	listFeedItems,
	listMenuPages,
	listPublicPosts,
	listSitemapEntries
} from '../public/public-posts';
import { apiRequest, insertTestApiKey } from '../testing/api';
import { TestCookieJar } from '../testing/cookie-jar';
import {
	createTestPost,
	draftInput,
	paragraphs,
	publishTestDraft,
	requireTranslation,
	saveTestDraft
} from '../testing/posts';
import { createTestRuntime } from '../testing/runtime';
import { hidePost } from '../workflow/moderation';
import { publishFromEditor, unpublishTranslation } from '../workflow/workflow';
import { createPage, updatePageSettings } from './pages';

const PASSWORD = 'Kx7-quiet-harbor-19';

let harness: ReturnType<typeof createTestRuntime>;

let founder: AuthUser;

let admin: AuthUser;

let author: AuthUser;

let key: string;

beforeEach(async () => {
	harness = createTestRuntime();
	ensureDefaultContentLanguage(harness.runtime.db, harness.runtime.env, createLogger('silent'));
	await harness.createUser({ email: 'founder@example.com', password: PASSWORD, role: 'founder' });
	await harness.createUser({ email: 'admin@example.com', password: PASSWORD, role: 'admin' });
	await harness.createUser({ email: 'author@example.com', password: PASSWORD, name: 'Ada' });
	harness.runtime.db
		.update(user)
		.set({ canPublishDirectly: true })
		.where(eq(user.email, 'author@example.com'))
		.run();
	founder = (await harness.signIn('founder@example.com', PASSWORD)).actor;
	admin = (await harness.signIn('admin@example.com', PASSWORD)).actor;
	author = (await harness.signIn('author@example.com', PASSWORD)).actor;
	key = insertTestApiKey(harness.runtime.db, founder.id).key;
});

afterEach(() => {
	harness.dispose();
});

function request() {
	return harness.request(new TestCookieJar());
}

function newPage(owner: AuthUser = founder): string {
	const result = createPage(harness.runtime, owner, 'en');

	if (result.status !== 'created') {
		throw new Error(`Expected the page to be created, got ${result.status}`);
	}

	return result.postId;
}

function publishedPage(
	title: string,
	menuOrder: number | null = null,
	owner: AuthUser = founder
): string {
	const pageId = newPage(owner);

	expect(
		publishTestDraft(harness.runtime, request(), owner, pageId, {
			title,
			content: paragraphs(`${title} body`)
		})
	).toMatchObject({ status: 'done' });

	if (menuOrder !== null) {
		expect(
			updatePageSettings(harness.runtime, owner, pageId, { coverMediaId: null, menuOrder })
		).toBe('saved');
	}

	return pageId;
}

function publishedPost(title: string, extra = {}): string {
	const postId = createTestPost(harness.runtime, author);

	expect(
		publishTestDraft(harness.runtime, request(), author, postId, {
			title,
			content: paragraphs(`${title} body`),
			...extra
		})
	).toMatchObject({ status: 'done' });

	return postId;
}

async function call(
	endpoint: (runtime: typeof harness.runtime, event: ReturnType<typeof apiRequest>) => Response,
	path: string
) {
	const response = endpoint(harness.runtime, apiRequest(path, key));

	return { status: response.status, body: (await response.json()) as unknown };
}

function titlesOf(body: unknown): string[] {
	const { data } = body as { data: { translations: { title: string }[] }[] };

	return data.flatMap((entry) => entry.translations.map((translation) => translation.title));
}

describe('creating pages', () => {
	it('lets staff create a page and refuses authors', () => {
		expect(createPage(harness.runtime, founder, 'en')).toMatchObject({ status: 'created' });
		expect(createPage(harness.runtime, admin, 'en')).toMatchObject({ status: 'created' });
		expect(() => createPage(harness.runtime, author, 'en')).toThrow(
			expect.objectContaining({ status: 403 })
		);
		expect(createPage(harness.runtime, founder, 'xx')).toEqual({ status: 'unknown_language' });
	});

	it('keeps pages out of the list of posts and posts out of the list of pages', () => {
		const pageId = newPage();
		const postId = createTestPost(harness.runtime, founder);
		const { db } = harness.runtime;

		expect(listPosts(db, founder, true, 1, 'post').items.map((item) => item.id)).toEqual([
			postId
		]);
		expect(listPosts(db, founder, true, 1, 'page').items.map((item) => item.id)).toEqual([
			pageId
		]);
		expect(listPosts(db, founder, true, 1, 'card').items).toEqual([]);
	});

	it('lets the database refuse a page with a category, a changed kind or a post in the menu', () => {
		const pageId = newPage();
		const postId = createTestPost(harness.runtime, founder);
		const { db } = harness.runtime;
		const category = createCategory(harness.runtime, request(), founder, [
			{ languageCode: 'en', name: 'News', slug: null }
		]);

		if (category.status !== 'saved') {
			throw new Error('Expected the category to be saved');
		}

		expect(() =>
			db.update(posts).set({ categoryId: category.id }).where(eq(posts.id, pageId)).run()
		).toThrow(/a page cannot have a category/);
		expect(() =>
			db.update(posts).set({ isPage: false }).where(eq(posts.id, pageId)).run()
		).toThrow(/the kind of a post cannot change/);
		expect(() =>
			db.update(posts).set({ isPage: true }).where(eq(posts.id, postId)).run()
		).toThrow(/the kind of a post cannot change/);
		expect(() =>
			db.update(posts).set({ menuOrder: 1 }).where(eq(posts.id, postId)).run()
		).toThrow(/only a page has a place in the menu/);
		expect(
			updatePostSettings(harness.runtime, founder, pageId, {
				categoryId: category.id,
				coverMediaId: null
			})
		).toBe('unknown_category');
	});
});

describe('writing pages', () => {
	it('publishes a page with a title and content only', () => {
		const pageId = newPage();
		const input = draftInput(harness.runtime, founder, pageId, {
			title: 'About',
			content: paragraphs('Who we are')
		});

		expect(
			publishFromEditor(harness.runtime, request(), founder, pageId, 'en', input, null)
		).toMatchObject({ status: 'done' });

		const emptyPage = newPage();

		expect(
			publishFromEditor(
				harness.runtime,
				request(),
				founder,
				emptyPage,
				'en',
				draftInput(harness.runtime, founder, emptyPage, { title: 'Empty' }),
				null
			)
		).toMatchObject({ status: 'content_required' });
	});

	it('drops the tags of a page', () => {
		const pageId = newPage();

		saveTestDraft(harness.runtime, founder, pageId, { title: 'Contact', tags: 'one, two' });

		const editor = loadTranslationEditor(
			harness.runtime,
			founder,
			requireTranslation(harness.runtime, pageId)
		);

		expect(editor.draft.tags).toEqual([]);
		expect(findPublicTag(harness.runtime.db, 'en', 'one')).toBeNull();
	});

	it('lets only the owner change the settings and locks the menu for reviewed owners', () => {
		const pageId = publishedPage('About');

		expect(() =>
			updatePageSettings(harness.runtime, admin, pageId, { coverMediaId: null, menuOrder: 1 })
		).toThrow(expect.objectContaining({ status: 403 }));
		expect(
			updatePageSettings(harness.runtime, founder, pageId, {
				coverMediaId: null,
				menuOrder: 2
			})
		).toBe('saved');
		expect(
			updatePageSettings(harness.runtime, founder, createTestPost(harness.runtime, founder), {
				coverMediaId: null,
				menuOrder: 1
			})
		).toBe('not_found');

		const demotedPage = publishedPage('Imprint');

		harness.runtime.db
			.update(posts)
			.set({ ownerId: author.id })
			.where(eq(posts.id, demotedPage))
			.run();
		harness.runtime.db
			.update(user)
			.set({ canPublishDirectly: false })
			.where(eq(user.id, author.id))
			.run();

		const reviewed = { ...author, canPublishDirectly: false };

		expect(
			updatePageSettings(harness.runtime, reviewed, demotedPage, {
				coverMediaId: null,
				menuOrder: 3
			})
		).toBe('locked');
	});
});

describe('pages on the public site', () => {
	it('shows a page at its address and keeps it out of every list of posts', () => {
		publishedPost('Morning news', { tags: 'daily' });
		publishedPage('About us');

		const { db } = harness.runtime;
		const page = findPublicPost(db, 'en', 'about-us');

		expect(page).toMatchObject({ isPage: true, title: 'About us', tags: [], category: null });
		expect(findPublicPost(db, 'en', 'morning-news')).toMatchObject({ isPage: false });
		expect(listPublicPosts(db, 'en', 1)?.items.map((item) => item.title)).toEqual([
			'Morning news'
		]);
		expect(listFeedItems(db, 'en').map((item) => item.title)).toEqual(['Morning news']);
		expect(
			listSitemapEntries(db, 'en')
				.map((entry) => entry.slug)
				.sort()
		).toEqual(['about-us', 'morning-news']);
	});

	it('lists the menu pages in their order and only while they are public', () => {
		publishedPage('Contact', 20);
		publishedPage('About', 10);
		publishedPage('Imprint');

		const hidden = publishedPage('Hidden', 1, admin);
		const withdrawn = publishedPage('Withdrawn', 2);
		const draft = newPage();

		saveTestDraft(harness.runtime, founder, draft, { title: 'Draft' });
		updatePageSettings(harness.runtime, founder, draft, { coverMediaId: null, menuOrder: 0 });
		hidePost(harness.runtime, request(), founder, hidden, 'Wrong');
		unpublishTranslation(harness.runtime, request(), founder, withdrawn, 'en');

		expect(listMenuPages(harness.runtime.db, 'en')).toEqual([
			{ slug: 'about', title: 'About' },
			{ slug: 'contact', title: 'Contact' }
		]);
		expect(findPublicPost(harness.runtime.db, 'en', 'hidden')).toBeNull();
		expect(findPublicPost(harness.runtime.db, 'en', 'withdrawn')).toBeNull();
	});

	it('gives a page and a post with the same title different addresses', () => {
		publishedPost('About');
		publishedPage('About');

		const { db } = harness.runtime;
		const pageSlug = requireTranslation(
			harness.runtime,
			listPosts(db, founder, true, 1, 'page').items[0].id
		).slug;

		expect(pageSlug).not.toBe('about');
		expect(findPublicPost(db, 'en', 'about')).toMatchObject({ isPage: false });
		expect(findPublicPost(db, 'en', pageSlug ?? '')).toMatchObject({ isPage: true });
	});

	it('drops the tags of a page when it is published', () => {
		const pageId = newPage();

		expect(
			publishTestDraft(harness.runtime, request(), founder, pageId, {
				title: 'Tagged',
				content: paragraphs('Body'),
				tags: 'one, two'
			})
		).toMatchObject({ status: 'done' });
		expect(findPublicPost(harness.runtime.db, 'en', 'tagged')).toMatchObject({ tags: [] });
		expect(findPublicTag(harness.runtime.db, 'en', 'one')).toBeNull();
	});

	it('leads from an earlier slug of a page to the current one', () => {
		const pageId = publishedPage('Old terms');

		expect(
			publishTestDraft(harness.runtime, request(), founder, pageId, { slug: 'terms' })
		).toMatchObject({ status: 'done' });
		expect(findMovedPostSlug(harness.runtime.db, 'en', 'old-terms')).toBe('terms');
	});
});

describe('pages in the API', () => {
	it('serves pages from their own endpoints and never from the post endpoints', async () => {
		const postId = publishedPost('Morning news', { tags: 'daily' });
		const pageId = publishedPage('About us', 5);

		publishedPage('Contact');

		const listedPosts = await call(postsEndpoint, '/posts');
		const listedPages = await call(pagesEndpoint, '/pages');
		const menuPages = await call(pagesEndpoint, '/pages?menu=true');

		expect(titlesOf(listedPosts.body)).toEqual(['Morning news']);
		expect(titlesOf(listedPages.body)).toEqual(['About us', 'Contact']);
		expect(titlesOf(menuPages.body)).toEqual(['About us']);
		expect(listedPages.body).toMatchObject({
			data: [{ id: pageId, menu_order: 5, cover: null }, { menu_order: null }],
			meta: { total: 2 }
		});

		const [first] = (listedPages.body as { data: { translations: object[] }[] }).data;

		expect(first.translations[0]).not.toHaveProperty('tags');
		expect(first.translations[0]).toMatchObject({ slug: 'about-us', previous_slugs: [] });
		expect(first).not.toHaveProperty('author');
		expect(first).not.toHaveProperty('category');

		const asPost =
			(id: string) =>
			(runtime: typeof harness.runtime, event: ReturnType<typeof apiRequest>) =>
				postEndpoint(runtime, event, id);
		const asPage =
			(id: string) =>
			(runtime: typeof harness.runtime, event: ReturnType<typeof apiRequest>) =>
				pageEndpoint(runtime, event, id);
		const postBySlug =
			(slug: string) =>
			(runtime: typeof harness.runtime, event: ReturnType<typeof apiRequest>) =>
				postBySlugEndpoint(runtime, event, 'en', slug);
		const pageBySlug =
			(slug: string) =>
			(runtime: typeof harness.runtime, event: ReturnType<typeof apiRequest>) =>
				pageBySlugEndpoint(runtime, event, 'en', slug);

		expect((await call(asPost(pageId), `/posts/${pageId}`)).status).toBe(404);
		expect((await call(asPage(pageId), `/pages/${pageId}`)).status).toBe(200);
		expect((await call(asPage(postId), `/pages/${postId}`)).status).toBe(404);
		expect((await call(postBySlug('about-us'), '/posts/by-slug/en/about-us')).status).toBe(404);
		expect((await call(pageBySlug('about-us'), '/pages/by-slug/en/about-us')).status).toBe(200);
		expect(
			(await call(pageBySlug('morning-news'), '/pages/by-slug/en/morning-news')).status
		).toBe(404);
		expect((await call(pagesEndpoint, '/pages?menu=maybe')).status).toBe(400);

		expect(
			publishTestDraft(harness.runtime, request(), founder, pageId, { slug: 'who-we-are' })
		).toMatchObject({ status: 'done' });
		expect((await call(postBySlug('about-us'), '/posts/by-slug/en/about-us')).status).toBe(404);

		const moved = await call(pageBySlug('about-us'), '/pages/by-slug/en/about-us');

		expect(moved.status).toBe(200);
		expect(moved.body).toMatchObject({
			data: {
				id: pageId,
				translations: [{ slug: 'who-we-are', previous_slugs: ['about-us'] }]
			}
		});

		const tags = await call(tagsEndpoint, '/tags?lang=en');

		expect(tags.body).toMatchObject({ meta: { total: 1 } });
	});

	it('hides pages from a key that is limited to categories', async () => {
		const category = createCategory(harness.runtime, request(), founder, [
			{ languageCode: 'en', name: 'News', slug: null }
		]);

		if (category.status !== 'saved') {
			throw new Error('Expected the category to be saved');
		}

		publishedPage('About us');
		key = insertTestApiKey(harness.runtime.db, founder.id, {
			categories: [category.id]
		}).key;

		expect(titlesOf((await call(pagesEndpoint, '/pages')).body)).toEqual([]);
	});
});

describe('page events', () => {
	it('announces a page with page events and its own subject', () => {
		harness.runtime.db
			.insert(webhooks)
			.values({
				url: 'https://hooks.example.com',
				events: ['page.published', 'post.published', 'page.deleted'],
				enabled: true,
				secretCiphertext: 'test',
				createdBy: founder.id
			})
			.run();

		const pageId = publishedPage('About us');
		const deliveries = harness.runtime.db.select().from(webhookDeliveries).all();

		expect(deliveries.map((delivery) => delivery.event)).toEqual(['page.published']);
		expect(JSON.parse(deliveries[0].payload)).toMatchObject({
			event: 'page.published',
			page_id: pageId,
			slugs: { en: 'about-us' }
		});
		expect(JSON.parse(deliveries[0].payload)).not.toHaveProperty('post_id');

		expect(deletePost(harness.runtime, request(), founder, pageId)).toBe('deleted');
		expect(
			harness.runtime.db
				.select()
				.from(webhookDeliveries)
				.all()
				.map((delivery) => delivery.event)
				.sort()
		).toEqual(['page.deleted', 'page.published']);
	});
});
