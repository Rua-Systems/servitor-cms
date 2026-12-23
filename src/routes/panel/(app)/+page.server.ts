import { requireActor } from '#lib/server/auth/actor.ts';
import { defaultLanguageCode, listContentLanguages } from '#lib/server/languages/languages.ts';
import { can } from '#lib/server/permissions/permissions.ts';
import { listPosts } from '#lib/server/posts/posts.ts';
import type { PostListItem } from '#lib/server/posts/posts.interfaces.ts';
import { getRuntime } from '#lib/server/runtime.ts';
import { listMostViewed } from '#lib/server/views/views.ts';
import { listReviewQueue } from '#lib/server/workflow/reviews.ts';
import type { PageServerLoad } from './$types';

const RECENT_LIMIT = 6;

const MOST_VIEWED_LIMIT = 5;

const DASHBOARD_VIEW_DAYS = 30;

export const load: PageServerLoad = ({ locals }) => {
	const { user } = requireActor(locals);
	const { db } = getRuntime();
	const posts = listPosts(db, user, false, 1);
	const cards = listPosts(db, user, false, 1, 'card');
	let pageItems: PostListItem[] = [];

	if (can(user, 'page.create', null)) {
		pageItems = listPosts(db, user, false, 1, 'page').items;
	}

	const recent = [...posts.items, ...cards.items, ...pageItems]
		.sort((first, second) => second.updatedAt.getTime() - first.updatedAt.getTime())
		.slice(0, RECENT_LIMIT);
	let reviewCount: number | null = null;

	if (can(user, 'review.list', null)) {
		reviewCount = listReviewQueue(db, user).length;
	}

	const mostViewed = listMostViewed(
		db,
		user,
		can(user, 'post.list_all', null),
		DASHBOARD_VIEW_DAYS,
		MOST_VIEWED_LIMIT
	);

	return {
		recent,
		mostViewed,
		viewDays: DASHBOARD_VIEW_DAYS,
		postCount: posts.total,
		cardCount: cards.total,
		reviewCount,
		canCreate: can(user, 'post.create', null),
		languages: listContentLanguages(db),
		defaultLanguage: defaultLanguageCode(db)
	};
};
