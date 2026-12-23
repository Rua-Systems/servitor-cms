import { listMenuPages, listPublicLanguages } from '#lib/server/public/public-posts.ts';
import { publicLanguageParam, requirePublicSite } from '#lib/server/public/public-site.ts';
import { getRuntime } from '#lib/server/runtime.ts';
import type { LayoutServerLoad } from './$types';

export const csr = false;

export const load: LayoutServerLoad = ({ params }) => {
	const { db } = getRuntime();
	const settings = requirePublicSite(db);
	const language = publicLanguageParam(db, params.lang);

	return {
		siteName: settings.siteName,
		language,
		languages: listPublicLanguages(db),
		menu: listMenuPages(db, language.code)
	};
};
