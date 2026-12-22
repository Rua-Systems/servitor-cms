import { error } from '@sveltejs/kit';
import { z } from 'zod';
import { requireActor } from '#lib/server/auth/actor.ts';
import { defaultLanguageCode } from '#lib/server/languages/languages.ts';
import { languageParam, postIdParam } from '#lib/server/posts/post-form.ts';
import { loadPostPreview } from '#lib/server/public/preview.ts';
import { findPublicLanguage } from '#lib/server/public/public-posts.ts';
import { postSeo } from '#lib/server/public/seo.ts';
import { getRuntime } from '#lib/server/runtime.ts';
import { loadSystemSettings } from '#lib/server/settings/system-settings.ts';
import type { PageServerLoad } from './$types';

const revisionSchema = z.uuid().nullable();

export const csr = false;

export const load: PageServerLoad = ({ locals, params, url }) => {
	const { user } = requireActor(locals);
	const postId = postIdParam(params.id);
	const languageCode = languageParam(params.language);
	const revision = revisionSchema.safeParse(url.searchParams.get('revision'));

	if (!revision.success) {
		error(404, { message: 'Not found' });
	}

	const { db, env } = getRuntime();
	const post = loadPostPreview(db, user, postId, languageCode, revision.data);

	if (post === null) {
		error(404, { message: 'Not found' });
	}

	const siteName = loadSystemSettings(db).siteName;
	const languageName = findPublicLanguage(db, languageCode)?.nativeName ?? languageCode;

	return {
		post,
		siteName,
		seo: postSeo({
			origin: env.ORIGIN,
			siteName,
			defaultLanguage: defaultLanguageCode(db),
			post,
			feedTitle: `${siteName} · ${languageName}`,
			robots: 'noindex, nofollow'
		})
	};
};
