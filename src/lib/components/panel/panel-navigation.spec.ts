import { describe, expect, it } from 'vitest';
import type { PanelNavigationAccess } from '#lib/modules/interfaces/navigation.interfaces.ts';
import { isActiveLink, panelNavigation } from './panel-navigation';

const AUTHOR: PanelNavigationAccess = {
	reviews: false,
	users: false,
	audit: false,
	languages: false,
	categories: false,
	cardTypes: false,
	settings: false,
	backups: false,
	apiKeys: false,
	cors: false,
	webhooks: false
};

const ADMIN: PanelNavigationAccess = {
	...AUTHOR,
	reviews: true,
	users: true,
	audit: true,
	languages: true,
	categories: true,
	cardTypes: true
};

const FOUNDER: PanelNavigationAccess = {
	reviews: true,
	users: true,
	audit: true,
	languages: true,
	categories: true,
	cardTypes: true,
	settings: true,
	backups: true,
	apiKeys: true,
	cors: true,
	webhooks: true
};

function links(access: PanelNavigationAccess): string[] {
	return panelNavigation(access)
		.flatMap((group) => group.items.map((item) => item.href))
		.sort();
}

describe('panelNavigation', () => {
	it('shows an author the dashboard, the account, the content and the documentation', () => {
		expect(links(AUTHOR)).toEqual([
			'/docs',
			'/panel',
			'/panel/account/profile',
			'/panel/cards',
			'/panel/media',
			'/panel/posts'
		]);
	});

	it('adds reviews, the content structure, users and the audit log for an admin', () => {
		expect(links(ADMIN)).toEqual([
			'/docs',
			'/panel',
			'/panel/account/profile',
			'/panel/audit',
			'/panel/card-types',
			'/panel/cards',
			'/panel/categories',
			'/panel/languages',
			'/panel/media',
			'/panel/posts',
			'/panel/reviews',
			'/panel/users'
		]);
	});

	it('adds the integrations, the settings and the backups for the founder', () => {
		expect(links(FOUNDER)).toEqual([
			'/docs',
			'/panel',
			'/panel/account/profile',
			'/panel/api-keys',
			'/panel/audit',
			'/panel/backups',
			'/panel/card-types',
			'/panel/cards',
			'/panel/categories',
			'/panel/cors',
			'/panel/languages',
			'/panel/media',
			'/panel/posts',
			'/panel/reviews',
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
