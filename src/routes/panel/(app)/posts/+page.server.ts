import { fail, redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import { requireActor } from '#lib/server/auth/actor.ts';
import { readFormFields } from '#lib/server/http/form.ts';
import { defaultLanguageCode, listContentLanguages } from '#lib/server/languages/languages.ts';
import { readPageNumber } from '#lib/server/media/media-form.ts';
import { can, requirePermission } from '#lib/server/permissions/permissions.ts';
import {
	postListParams,
	readLanguageCode,
	readPostListFilters
} from '#lib/server/posts/post-form.ts';
import { createPost, listPosts } from '#lib/server/posts/posts.ts';
import { getRuntime } from '#lib/server/runtime.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals, url }) => {
	const { user } = requireActor(locals);

	requirePermission(user, 'post.list', null);

	const { db } = getRuntime();
	const canListAll = can(user, 'post.list_all', null);
	const showAll = canListAll && url.searchParams.get('scope') === 'all';
	const filters = readPostListFilters(url.searchParams);

	return {
		posts: listPosts(
			db,
			user,
			showAll,
			readPageNumber(url.searchParams.get('page')),
			'post',
			filters
		),
		filters,
		listParams: postListParams(filters, showAll),
		showAll,
		canListAll,
		languages: listContentLanguages(db),
		defaultLanguage: defaultLanguageCode(db)
	};
};

export const actions: Actions = {
	create: async (event) => {
		const { user } = requireActor(event.locals);

		requirePermission(user, 'post.create', null);

		const languageCode = readLanguageCode((await readFormFields(event.request)).languageCode);

		if (languageCode === null) {
			return fail(400, { error: 'unknown_language' as const });
		}

		const result = createPost(getRuntime(), user, languageCode);

		if (result.status !== 'created') {
			return fail(400, { error: result.status });
		}

		redirect(303, resolve(`panel/posts/${result.postId}/${result.languageCode}`));
	}
};
