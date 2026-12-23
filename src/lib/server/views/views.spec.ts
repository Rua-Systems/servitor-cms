import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { postsEndpoint } from '../api/api-endpoints';
import type { AuthUser } from '../auth/auth';
import { createCategory } from '../categories/categories';
import { contentLanguages, postTranslations, postViewDays, user } from '../db/schema';
import { ensureDefaultContentLanguage } from '../languages/languages';
import { createLogger } from '../logging/logger';
import { addTranslation, deletePost, listPosts, updatePostSettings } from '../posts/posts';
import { apiRequest, insertTestApiKey } from '../testing/api';
import { TestCookieJar } from '../testing/cookie-jar';
import { createTestPost, paragraphs, publishTestDraft } from '../testing/posts';
import { createTestRuntime } from '../testing/runtime';
import { hidePost } from '../workflow/moderation';
import { carriesSessionCookie } from '../auth/auth-cookies';
import { ViewGate } from './view-gate';
import { countsAsView, listMostViewed, recordPostView } from './views';
import type { ViewRequest } from './views.interfaces';
import { visitorAddress } from './visitor-address';

const PASSWORD = 'Kx7-quiet-harbor-19';

const BROWSER =
	'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36';

const READER: ViewRequest = {
	method: 'GET',
	ip: '203.0.113.7',
	userAgent: BROWSER,
	purpose: null,
	signedIn: false
};

let harness: ReturnType<typeof createTestRuntime>;

let founder: AuthUser;

let author: AuthUser;

let other: AuthUser;

beforeEach(async () => {
	harness = createTestRuntime();
	ensureDefaultContentLanguage(harness.runtime.db, harness.runtime.env, createLogger('silent'));
	harness.runtime.db
		.insert(contentLanguages)
		.values({ code: 'de', name: 'German', nativeName: 'Deutsch', sortOrder: 1 })
		.run();
	await harness.createUser({ email: 'founder@example.com', password: PASSWORD, role: 'founder' });
	await harness.createUser({ email: 'author@example.com', password: PASSWORD, name: 'Ada' });
	await harness.createUser({ email: 'other@example.com', password: PASSWORD, name: 'Oz' });
	harness.runtime.db.update(user).set({ canPublishDirectly: true }).run();
	founder = (await harness.signIn('founder@example.com', PASSWORD)).actor;
	author = (await harness.signIn('author@example.com', PASSWORD)).actor;
	other = (await harness.signIn('other@example.com', PASSWORD)).actor;
});

afterEach(() => {
	harness.dispose();
});

function request() {
	return harness.request(new TestCookieJar());
}

function published(title: string, owner: AuthUser = author): string {
	const postId = createTestPost(harness.runtime, owner);

	expect(
		publishTestDraft(harness.runtime, request(), owner, postId, {
			title,
			content: paragraphs(title)
		})
	).toMatchObject({ status: 'done' });

	return postId;
}

function translationOf(postId: string, languageCode = 'en'): string {
	const row = harness.runtime.db
		.select({ id: postTranslations.id, languageCode: postTranslations.languageCode })
		.from(postTranslations)
		.where(eq(postTranslations.postId, postId))
		.all()
		.find((entry) => entry.languageCode === languageCode);

	if (row === undefined) {
		throw new Error('Expected the translation to exist');
	}

	return row.id;
}

function view(postId: string, visitors: number, day = '2026-12-23', languageCode = 'en'): void {
	for (let index = 0; index < visitors; index += 1) {
		recordPostView(
			harness.runtime,
			{ ...READER, ip: `198.51.100.${String(index)}` },
			translationOf(postId, languageCode),
			new Date(`${day}T12:00:00Z`)
		);
	}
}

function stored(): { day: string; views: number }[] {
	return harness.runtime.db
		.select({ day: postViewDays.day, views: postViewDays.views })
		.from(postViewDays)
		.orderBy(postViewDays.day)
		.all();
}

async function titles(key: string, query: string): Promise<string[]> {
	const response = postsEndpoint(harness.runtime, apiRequest(`/posts?${query}`, key));
	const body = (await response.json()) as { data: { translations: { title: string }[] }[] };

	return body.data.map((entry) => entry.translations[0].title);
}

describe('countsAsView', () => {
	it('counts a reader with a browser and a known address', () => {
		expect(countsAsView(READER)).toBe(true);
	});

	it('leaves out everything that is not a person reading the page', () => {
		const refused: Partial<ViewRequest>[] = [
			{ method: 'HEAD' },
			{ signedIn: true },
			{ ip: null },
			{ userAgent: null },
			{ userAgent: '  ' },
			{
				userAgent:
					'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)'
			},
			{ userAgent: 'curl/8.5.0' },
			{ userAgent: 'facebookexternalhit/1.1' },
			{ userAgent: `${BROWSER} HeadlessChrome/140.0` },
			{ purpose: 'prefetch' },
			{ purpose: 'prefetch;prerender' },
			{ purpose: 'preview' }
		];

		for (const change of refused) {
			expect(countsAsView({ ...READER, ...change }), JSON.stringify(change)).toBe(false);
		}
	});
});

describe('visitorAddress and carriesSessionCookie', () => {
	it('keeps an IPv4 address and cuts an IPv6 address to its network', () => {
		expect(visitorAddress(' 203.0.113.7 ')).toBe('203.0.113.7');
		expect(visitorAddress('::ffff:203.0.113.7')).toBe('203.0.113.7');
		expect(visitorAddress('2001:DB8:00aa:0001:1:2:3:4')).toBe('2001:db8:aa:1');
		expect(visitorAddress('2001:db8::1')).toBe('2001:db8:0:0');
		expect(visitorAddress('::1')).toBe('0:0:0:0');
		expect(visitorAddress('fe80::1%eth0')).toBe('fe80:0:0:0');
	});

	it('recognises the session cookie of the panel under each of its names', () => {
		expect(carriesSessionCookie(null)).toBe(false);
		expect(carriesSessionCookie('theme=dark; locale=tr')).toBe(false);
		expect(carriesSessionCookie('theme=dark; servitor.session_token=abc.def')).toBe(true);
		expect(carriesSessionCookie('__Host-servitor.session_token=abc')).toBe(true);
		expect(carriesSessionCookie('__Secure-servitor.session_token=abc')).toBe(true);
		expect(carriesSessionCookie('other=servitor.session_token')).toBe(false);
	});
});

describe('ViewGate', () => {
	it('lets a visitor through once a day for each subject and forgets on the next day', () => {
		const gate = new ViewGate();

		expect(gate.firstOnDay('2026-12-23', 'a', 'post-1')).toBe(true);
		expect(gate.firstOnDay('2026-12-23', 'a', 'post-1')).toBe(false);
		expect(gate.firstOnDay('2026-12-23', 'a', 'post-2')).toBe(true);
		expect(gate.firstOnDay('2026-12-23', 'b', 'post-1')).toBe(true);
		expect(gate.firstOnDay('2026-12-24', 'a', 'post-1')).toBe(true);
		expect(gate.firstOnDay('2026-12-24', 'a', 'post-1')).toBe(false);
	});

	it('starts over when it is full instead of growing', () => {
		const gate = new ViewGate(2);
		const day = '2026-12-23';

		expect(gate.firstOnDay(day, 'a', 'post')).toBe(true);
		expect(gate.firstOnDay(day, 'b', 'post')).toBe(true);
		expect(gate.firstOnDay(day, 'c', 'post')).toBe(true);
		expect(gate.firstOnDay(day, 'c', 'post')).toBe(false);
		expect(gate.firstOnDay(day, 'a', 'post')).toBe(true);
	});
});

describe('recordPostView', () => {
	it('adds one view per visitor and day and keeps nothing about the visitor', () => {
		const postId = published('Counted');
		const translationId = translationOf(postId);
		const noon = new Date('2026-12-23T12:00:00Z');

		expect(recordPostView(harness.runtime, READER, translationId, noon)).toBe(true);
		expect(recordPostView(harness.runtime, READER, translationId, noon)).toBe(false);
		expect(
			recordPostView(harness.runtime, { ...READER, ip: '203.0.113.8' }, translationId, noon)
		).toBe(true);
		expect(
			recordPostView(harness.runtime, { ...READER, signedIn: true }, translationId, noon)
		).toBe(false);
		expect(stored()).toEqual([{ day: '2026-12-23', views: 2 }]);

		const columns = harness.runtime.db.$client
			.prepare("select name from pragma_table_info('post_view_days')")
			.all()
			.map((row) => (row as { name: string }).name);

		expect(columns).toEqual(['translation_id', 'day', 'views']);
	});

	it('counts an address once a day for a post, whatever browser it names', () => {
		const translationId = translationOf(published('One address'));
		const noon = new Date('2026-12-23T12:00:00Z');
		const counted = Array.from({ length: 20 }, (_unused, index) =>
			recordPostView(
				harness.runtime,
				{ ...READER, userAgent: `${BROWSER} Variant/${String(index)}` },
				translationId,
				noon
			)
		);

		expect(counted.filter(Boolean)).toHaveLength(1);
		expect(stored()).toEqual([{ day: '2026-12-23', views: 1 }]);
	});

	it('treats the addresses of one IPv6 network as one visitor', () => {
		const translationId = translationOf(published('Six'));
		const noon = new Date('2026-12-23T12:00:00Z');
		const from = (ip: string) =>
			recordPostView(harness.runtime, { ...READER, ip }, translationId, noon);

		expect(from('2001:db8:aa:1::1')).toBe(true);
		expect(from('2001:0db8:00aa:0001:ffff:ffff:ffff:ffff')).toBe(false);
		expect(from('2001:db8:aa:2::1')).toBe(true);
		expect(from('::ffff:203.0.113.7')).toBe(true);
		expect(from('203.0.113.7')).toBe(false);
	});

	it('starts a new row on the next UTC day', () => {
		const postId = published('Days');

		view(postId, 2, '2026-12-23');
		view(postId, 1, '2026-12-24');

		expect(stored()).toEqual([
			{ day: '2026-12-23', views: 2 },
			{ day: '2026-12-24', views: 1 }
		]);
	});

	it('does not fail the page when the view cannot be stored', () => {
		expect(recordPostView(harness.runtime, READER, 'no-such-translation')).toBe(false);
		expect(stored()).toEqual([]);
	});

	it('lets a post with views be deleted', () => {
		const postId = published('Gone');

		view(postId, 3);

		expect(deletePost(harness.runtime, request(), author, postId)).toBe('deleted');
		expect(stored()).toEqual([]);
	});
});

describe('views in the panel', () => {
	it('adds up the views of all translations of a post in the lists', () => {
		const postId = published('Both');
		const quiet = published('Quiet');

		expect(addTranslation(harness.runtime, author, postId, 'de')).toMatchObject({
			status: 'added'
		});
		expect(
			publishTestDraft(
				harness.runtime,
				request(),
				author,
				postId,
				{ title: 'Beide', content: paragraphs('Text') },
				'de'
			)
		).toMatchObject({ status: 'done' });
		view(postId, 2, '2026-12-01');
		view(postId, 3, '2026-12-23', 'de');

		const items = listPosts(harness.runtime.db, author, false, 1).items;

		expect(items.find((item) => item.id === postId)?.views).toBe(5);
		expect(items.find((item) => item.id === quiet)?.views).toBe(0);
	});

	it('lists the most read translations of the last days within what the user may list', () => {
		const mine = published('Mine');
		const theirs = published('Theirs', other);
		const old = published('Old');
		const now = new Date('2026-12-23T12:00:00Z');

		view(mine, 2, '2026-12-22');
		view(theirs, 5, '2026-12-23');
		view(old, 9, '2026-11-01');

		const { db } = harness.runtime;
		const names = (actor: AuthUser, all: boolean) =>
			listMostViewed(db, actor, all, 30, 5, now).map((entry) => [entry.title, entry.views]);

		expect(names(author, false)).toEqual([['Mine', 2]]);
		expect(() => names(author, true)).toThrow(expect.objectContaining({ status: 403 }));
		expect(names(founder, true)).toEqual([
			['Theirs', 5],
			['Mine', 2]
		]);
		expect(listMostViewed(db, founder, true, 30, 1, now)).toHaveLength(1);
		expect(listMostViewed(db, author, false, 60, 5, now).map((entry) => entry.title)).toEqual([
			'Old',
			'Mine'
		]);
	});
});

describe('the views sort of the API', () => {
	it('orders posts by recent views inside the scope of the key', async () => {
		const today = new Date().toISOString().slice(0, 10);
		const boats = createCategory(harness.runtime, request(), founder, [
			{ languageCode: 'en', name: 'Boats', slug: null }
		]);

		if (boats.status !== 'saved') {
			throw new Error('Expected the category to be saved');
		}

		const quiet = published('Quiet');
		const busy = published('Busy');
		const busiest = published('Busiest');
		const hidden = published('Hidden');
		const unread = published('Unread');

		view(quiet, 1, today);
		view(busy, 3, today);
		view(busiest, 5, today);
		view(hidden, 9, today);
		view(quiet, 50, '2020-01-01');
		hidePost(harness.runtime, request(), founder, hidden, 'Wrong');

		for (const postId of [quiet, busiest]) {
			expect(
				updatePostSettings(harness.runtime, author, postId, {
					categoryId: boats.id,
					coverMediaId: null
				})
			).toBe('saved');
		}

		const all = insertTestApiKey(harness.runtime.db, founder.id).key;
		const limited = insertTestApiKey(harness.runtime.db, founder.id, {
			categories: [boats.id]
		}).key;

		expect(await titles(all, 'sort=views')).toEqual(['Busiest', 'Busy', 'Quiet', 'Unread']);
		expect(await titles(all, 'sort=views&order=asc')).toEqual([
			'Unread',
			'Quiet',
			'Busy',
			'Busiest'
		]);
		expect(await titles(limited, 'sort=views')).toEqual(['Busiest', 'Quiet']);
		expect(unread).not.toBe(quiet);

		const response = postsEndpoint(harness.runtime, apiRequest('/posts?sort=views', all));

		expect(response.headers.get('last-modified')).toBeNull();
		expect(response.headers.get('etag')).not.toBeNull();
		expect(JSON.stringify(await response.json())).not.toContain('views');
	});
});
