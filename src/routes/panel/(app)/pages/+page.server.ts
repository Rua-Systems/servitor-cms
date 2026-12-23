import { fail, redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import { requireActor } from '#lib/server/auth/actor.ts';
import { readFormFields } from '#lib/server/http/form.ts';
import { defaultLanguageCode, listContentLanguages } from '#lib/server/languages/languages.ts';
import { readPageNumber } from '#lib/server/media/media-form.ts';
import { createPage } from '#lib/server/pages/pages.ts';
import { requirePermission } from '#lib/server/permissions/permissions.ts';
import {
	postListParams,
	readLanguageCode,
	readPostListFilters
} from '#lib/server/posts/post-form.ts';
import { listPosts } from '#lib/server/posts/posts.ts';
import { getRuntime } from '#lib/server/runtime.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals, url }) => {
	const { user } = requireActor(locals);

	requirePermission(user, 'page.create', null);

	const { db } = getRuntime();
	const filters = readPostListFilters(url.searchParams);

	return {
		pages: listPosts(
			db,
			user,
			true,
			readPageNumber(url.searchParams.get('page')),
			'page',
			filters
		),
		filters,
		listParams: postListParams(filters, false),
		languages: listContentLanguages(db),
		defaultLanguage: defaultLanguageCode(db)
	};
};

export const actions: Actions = {
	create: async (event) => {
		const { user } = requireActor(event.locals);

		requirePermission(user, 'page.create', null);

		const languageCode = readLanguageCode((await readFormFields(event.request)).languageCode);

		if (languageCode === null) {
			return fail(400, { error: 'unknown_language' as const });
		}

		const result = createPage(getRuntime(), user, languageCode);

		if (result.status !== 'created') {
			return fail(400, { error: result.status });
		}

		redirect(303, resolve(`panel/posts/${result.postId}/${result.languageCode}`));
	}
};
