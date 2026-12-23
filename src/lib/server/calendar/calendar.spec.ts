import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { AuthUser } from '../auth/auth';
import { postTranslations, user } from '../db/schema';
import { ensureDefaultContentLanguage } from '../languages/languages';
import { createLogger } from '../logging/logger';
import { createPage } from '../pages/pages';
import { TestCookieJar } from '../testing/cookie-jar';
import { createTestPost, paragraphs, publishTestDraft, saveTestDraft } from '../testing/posts';
import { createTestRuntime } from '../testing/runtime';
import { hidePost } from '../workflow/moderation';
import { unpublishTranslation } from '../workflow/workflow';
import { listCalendarEntries, listUndatedEntries, readCalendarMonth } from './calendar';

const PASSWORD = 'Kx7-quiet-harbor-19';

const JANUARY = { year: 2090, month: 1 };

let harness: ReturnType<typeof createTestRuntime>;

let founder: AuthUser;

let author: AuthUser;

let other: AuthUser;

beforeEach(async () => {
	harness = createTestRuntime();
	ensureDefaultContentLanguage(harness.runtime.db, harness.runtime.env, createLogger('silent'));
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

function draft(owner: AuthUser, title: string): string {
	const postId = createTestPost(harness.runtime, owner);

	saveTestDraft(harness.runtime, owner, postId, { title, content: paragraphs(title) });

	return postId;
}

function place(
	owner: AuthUser,
	title: string,
	status: 'scheduled' | 'published' | 'pending_review',
	at: string
): string {
	const time = new Date(at);
	const postId = createTestPost(harness.runtime, owner);
	const input = { title, content: paragraphs(title) };
	const { db } = harness.runtime;

	if (status === 'pending_review') {
		saveTestDraft(harness.runtime, owner, postId, input);
		db.update(postTranslations)
			.set({ status, scheduledAt: time })
			.where(eq(postTranslations.postId, postId))
			.run();

		return postId;
	}

	if (status === 'scheduled') {
		expect(
			publishTestDraft(harness.runtime, request(), owner, postId, input, 'en', time)
		).toMatchObject({ status: 'done', outcome: 'scheduled' });

		return postId;
	}

	expect(publishTestDraft(harness.runtime, request(), owner, postId, input)).toMatchObject({
		status: 'done',
		outcome: 'published'
	});
	db.update(postTranslations)
		.set({ publishedAt: time })
		.where(eq(postTranslations.postId, postId))
		.run();

	return postId;
}

function titles(actor: AuthUser, includeOthers: boolean, month = JANUARY): string[] {
	return listCalendarEntries(harness.runtime.db, actor, includeOthers, month)
		.map((entry) => entry.title)
		.sort();
}

describe('readCalendarMonth', () => {
	const now = new Date('2026-12-23T10:00:00Z');

	it('reads a month and falls back to the current one', () => {
		expect(readCalendarMonth('2027-01', now)).toEqual({ year: 2027, month: 1 });
		expect(readCalendarMonth(null, now)).toEqual({ year: 2026, month: 12 });

		for (const value of ['2027-13', '2027-00', '2027-1', '27-01', '1999-12', '2101-01', 'x']) {
			expect(readCalendarMonth(value, now)).toEqual({ year: 2026, month: 12 });
		}
	});
});

describe('listCalendarEntries', () => {
	it('shows an author only their own entries', () => {
		place(author, 'Mine scheduled', 'scheduled', '2090-01-10T09:00:00Z');
		place(other, 'Theirs scheduled', 'scheduled', '2090-01-11T09:00:00Z');
		place(other, 'Theirs published', 'published', '2090-01-12T09:00:00Z');
		draft(other, 'Theirs draft');

		expect(titles(author, false)).toEqual(['Mine scheduled']);
		expect(() => titles(author, true)).toThrow(expect.objectContaining({ status: 403 }));
		expect(
			listUndatedEntries(harness.runtime.db, author, false, 10).items.map(
				(entry) => entry.title
			)
		).toEqual([]);
		expect(() => listUndatedEntries(harness.runtime.db, author, true, 10)).toThrow(
			expect.objectContaining({ status: 403 })
		);
		expect(titles(founder, false)).toEqual([]);
		expect(titles(founder, true)).toEqual([
			'Mine scheduled',
			'Theirs published',
			'Theirs scheduled'
		]);
	});

	it('dates an entry by its schedule until it is published', () => {
		place(author, 'Scheduled', 'scheduled', '2090-01-10T09:00:00Z');
		place(author, 'Pending', 'pending_review', '2090-01-11T09:00:00Z');
		place(author, 'Live', 'published', '2090-01-12T09:00:00Z');

		const entries = listCalendarEntries(harness.runtime.db, author, false, JANUARY);

		expect(
			entries
				.map((entry) => [entry.title, entry.status, entry.at?.toISOString(), entry.kind])
				.sort()
		).toEqual([
			['Live', 'published', '2090-01-12T09:00:00.000Z', 'post'],
			['Pending', 'pending_review', '2090-01-11T09:00:00.000Z', 'post'],
			['Scheduled', 'scheduled', '2090-01-10T09:00:00.000Z', 'post']
		]);
		expect(entries.every((entry) => entry.own && entry.ownerName === 'Ada')).toBe(true);
		expect(entries.some((entry) => entry.hidden)).toBe(false);
	});

	it('marks a post that a moderator hid', () => {
		const postId = place(author, 'Hidden', 'published', '2090-01-12T09:00:00Z');

		hidePost(harness.runtime, request(), founder, postId, 'Wrong');

		expect(
			listCalendarEntries(harness.runtime.db, author, false, JANUARY).map((entry) => [
				entry.title,
				entry.status,
				entry.hidden
			])
		).toEqual([['Hidden', 'published', true]]);
	});

	it('covers the weeks around the month and nothing further', () => {
		place(author, 'Week before', 'scheduled', '2089-12-28T00:00:00Z');
		place(author, 'Week after', 'scheduled', '2090-02-06T23:00:00Z');
		place(author, 'Too early', 'scheduled', '2089-12-24T23:59:00Z');
		place(author, 'Too late', 'scheduled', '2090-02-08T00:00:00Z');

		expect(titles(author, false)).toEqual(['Week after', 'Week before']);
		expect(titles(author, false, { year: 2090, month: 6 })).toEqual([]);
	});

	it('leaves out drafts, unpublished posts and pending posts without a time', () => {
		draft(author, 'Draft');

		const pending = draft(author, 'Pending now');
		const unpublished = place(author, 'Unpublished', 'published', '2090-01-05T09:00:00Z');

		harness.runtime.db
			.update(postTranslations)
			.set({ status: 'pending_review' })
			.where(eq(postTranslations.postId, pending))
			.run();
		expect(unpublishTranslation(harness.runtime, request(), author, unpublished, 'en')).toBe(
			'unpublished'
		);

		expect(titles(author, false)).toEqual([]);

		const undated = listUndatedEntries(harness.runtime.db, author, false, 1);

		expect(undated.total).toBe(2);
		expect(undated.items).toHaveLength(1);
		expect(
			listUndatedEntries(harness.runtime.db, author, false, 10)
				.items.map((entry) => [entry.title, entry.status, entry.at])
				.sort()
		).toEqual([
			['Draft', 'draft', null],
			['Pending now', 'pending_review', null]
		]);
	});

	it('tells posts, cards and pages apart', () => {
		const page = createPage(harness.runtime, founder, 'en');

		if (page.status !== 'created') {
			throw new Error('Expected the page to be created');
		}

		expect(
			publishTestDraft(harness.runtime, request(), founder, page.postId, {
				title: 'About',
				content: paragraphs('About')
			})
		).toMatchObject({ status: 'done' });
		harness.runtime.db
			.update(postTranslations)
			.set({ publishedAt: new Date('2090-01-03T09:00:00Z') })
			.where(eq(postTranslations.postId, page.postId))
			.run();

		expect(
			listCalendarEntries(harness.runtime.db, founder, false, JANUARY).map((entry) => [
				entry.title,
				entry.kind
			])
		).toEqual([['About', 'page']]);
	});
});
