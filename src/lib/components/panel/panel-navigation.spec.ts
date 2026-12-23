import { describe, expect, it } from 'vitest';
import type { PanelNavigationAccess } from '#lib/modules/interfaces/navigation.interfaces.ts';
import {
	hasActiveLink,
	isActiveLink,
	navigationPathOf,
	panelFooterLinks,
	panelNavigation
} from './panel-navigation';

const AUTHOR: PanelNavigationAccess = {
	pages: false,
	reviews: false,
	users: false,
	audit: false,
	languages: false,
	categories: false,
	series: false,
	cardTypes: false,
	settings: false,
	backups: false,
	apiKeys: false,
	cors: false,
	webhooks: false
};

const ADMIN: PanelNavigationAccess = {
	...AUTHOR,
	pages: true,
	reviews: true,
	users: true,
	audit: true,
	languages: true,
	categories: true,
	series: true,
	cardTypes: true,
	apiKeys: true,
	cors: true,
	webhooks: true
};

const FOUNDER: PanelNavigationAccess = {
	pages: true,
	reviews: true,
	users: true,
	audit: true,
	languages: true,
	categories: true,
	series: true,
	cardTypes: true,
	settings: true,
	backups: true,
	apiKeys: true,
	cors: true,
	webhooks: true
};

function links(access: PanelNavigationAccess): string[] {
	return [...panelNavigation(access).flatMap((group) => group.items), ...panelFooterLinks()]
		.map((item) => item.href)
		.sort();
}

describe('panelNavigation', () => {
	it('shows an author the dashboard, the account, the content and the documentation', () => {
		expect(links(AUTHOR)).toEqual([
			'/docs',
			'/panel',
			'/panel/account/profile',
			'/panel/calendar',
			'/panel/cards',
			'/panel/media',
			'/panel/posts'
		]);
	});

	it('adds reviews, the structure, the integrations, users and the audit log for an admin', () => {
		expect(links(ADMIN)).toEqual([
			'/docs',
			'/panel',
			'/panel/account/profile',
			'/panel/api-keys',
			'/panel/audit',
			'/panel/calendar',
			'/panel/card-types',
			'/panel/cards',
			'/panel/categories',
			'/panel/cors',
			'/panel/languages',
			'/panel/media',
			'/panel/pages',
			'/panel/posts',
			'/panel/reviews',
			'/panel/series',
			'/panel/users',
			'/panel/webhooks'
		]);
	});

	it('adds the settings and the backups for the founder', () => {
		expect(links(FOUNDER)).toEqual([
			'/docs',
			'/panel',
			'/panel/account/profile',
			'/panel/api-keys',
			'/panel/audit',
			'/panel/backups',
			'/panel/calendar',
			'/panel/card-types',
			'/panel/cards',
			'/panel/categories',
			'/panel/cors',
			'/panel/languages',
			'/panel/media',
			'/panel/pages',
			'/panel/posts',
			'/panel/reviews',
			'/panel/series',
			'/panel/settings',
			'/panel/users',
			'/panel/webhooks'
		]);
	});

	it('links every page once', () => {
		const all = links(FOUNDER);

		expect(new Set(all).size).toBe(all.length);
	});
});

describe('the groups', () => {
	it('keep daily work apart from the structure, the integrations and the administration', () => {
		const groups = panelNavigation(FOUNDER).map((group) => [
			group.id,
			group.collapsible,
			group.items.map((item) => item.href)
		]);

		expect(groups).toEqual([
			['dashboard', false, ['/panel']],
			[
				'content',
				false,
				[
					'/panel/posts',
					'/panel/cards',
					'/panel/pages',
					'/panel/media',
					'/panel/calendar',
					'/panel/reviews'
				]
			],
			[
				'structure',
				true,
				['/panel/languages', '/panel/categories', '/panel/series', '/panel/card-types']
			],
			['integrations', true, ['/panel/api-keys', '/panel/webhooks', '/panel/cors']],
			[
				'administration',
				true,
				['/panel/users', '/panel/audit', '/panel/settings', '/panel/backups']
			]
		]);
	});

	it('leave out a group that has nothing for the viewer', () => {
		expect(panelNavigation(AUTHOR).map((group) => group.id)).toEqual(['dashboard', 'content']);
	});

	it('know whether the current page is one of theirs', () => {
		const administration = panelNavigation(FOUNDER)[4].items;

		expect(hasActiveLink('/panel/users/1', administration)).toBe(true);
		expect(hasActiveLink('/panel/posts', administration)).toBe(false);
	});
});

describe('navigationPathOf', () => {
	it('reads the section a page names and nothing else', () => {
		expect(navigationPathOf({ navigationSection: 'pages' })).toBe('/panel/pages');
		expect(navigationPathOf({ navigationSection: 'cards' })).toBe('/panel/cards');
		expect(navigationPathOf({ navigationSection: 'posts' })).toBe('/panel/posts');
		expect(navigationPathOf({ navigationSection: '/panel/users' })).toBeNull();
		expect(navigationPathOf({})).toBeNull();
	});
});

describe('isActiveLink', () => {
	it('matches the dashboard only exactly', () => {
		expect(isActiveLink('/panel', '/panel', true)).toBe(true);
		expect(isActiveLink('/panel/posts', '/panel', true)).toBe(false);
	});

	it('matches a section and the pages below it', () => {
		expect(isActiveLink('/panel/posts', '/panel/posts', false)).toBe(true);
		expect(isActiveLink('/panel/posts/1/en', '/panel/posts', false)).toBe(true);
		expect(isActiveLink('/panel/posts-archive', '/panel/posts', false)).toBe(false);
	});
});
