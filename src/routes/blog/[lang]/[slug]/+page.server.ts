import { error, redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import { defaultLanguageCode } from '#lib/server/languages/languages.ts';
import { findMovedPostSlug, findPublicPost } from '#lib/server/public/public-posts.ts';
import {
	publicLanguageParam,
	requirePublicSite,
	slugParam
} from '#lib/server/public/public-site.ts';
import { postSeo } from '#lib/server/public/seo.ts';
import { getRuntime } from '#lib/server/runtime.ts';
import { recordPostView, viewRequest } from '#lib/server/views/views.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = (event) => {
	const { params } = event;
	const runtime = getRuntime();
	const { db, env } = runtime;
	const settings = requirePublicSite(db);
	const language = publicLanguageParam(db, params.lang);
	const slug = slugParam(params.slug);
	const post = findPublicPost(db, language.code, slug);

	if (post === null) {
		const moved = findMovedPostSlug(db, language.code, slug);

		if (moved !== null) {
			redirect(301, resolve(`blog/${language.code}/${moved}`));
		}

		error(404, 'Not found');
	}

	recordPostView(runtime, viewRequest(event), post.translationId);

	return {
		post,
		seo: postSeo({
			origin: env.ORIGIN,
			siteName: settings.siteName,
			defaultLanguage: defaultLanguageCode(db),
			post,
			feedTitle: `${settings.siteName} · ${language.nativeName}`,
			robots: null
		})
	};
};
