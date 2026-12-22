import { error } from '@sveltejs/kit';
import { m } from '#lib/paraglide/messages.js';
import { blogIndexPath } from '#lib/public/paths.ts';
import { defaultLanguageCode } from '#lib/server/languages/languages.ts';
import { listPublicLanguages, listPublicPosts } from '#lib/server/public/public-posts.ts';
import {
	pageParam,
	publicLanguageParam,
	requirePublicSite
} from '#lib/server/public/public-site.ts';
import { languageIndexPaths, listingSeo } from '#lib/server/public/seo.ts';
import { getRuntime } from '#lib/server/runtime.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ params, url }) => {
	const { db, env } = getRuntime();
	const settings = requirePublicSite(db);
	const language = publicLanguageParam(db, params.lang);
	const page = pageParam(url);
	const listing = listPublicPosts(db, language.code, page);

	if (listing === null) {
		error(404, { message: 'Not found' });
	}

	let documentTitle = settings.siteName;

	if (page > 1) {
		documentTitle = m.public_page_title({ title: settings.siteName, page: String(page) });
	}

	return {
		listing,
		seo: listingSeo({
			origin: env.ORIGIN,
			siteName: settings.siteName,
			defaultLanguage: defaultLanguageCode(db),
			languageCode: language.code,
			documentTitle,
			title: settings.siteName,
			description: m.public_feed_description({
				site: settings.siteName,
				language: language.nativeName
			}),
			path: blogIndexPath(language.code),
			page,
			pageCount: listing.pageCount,
			feedTitle: `${settings.siteName} · ${language.nativeName}`,
			translatedPaths: languageIndexPaths(listPublicLanguages(db).map((entry) => entry.code))
		})
	};
};
