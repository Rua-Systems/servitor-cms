import { requireActor } from '#lib/server/auth/actor.ts';
import { listContentLanguages } from '#lib/server/languages/languages.ts';
import { requirePermission } from '#lib/server/permissions/permissions.ts';
import { getRuntime } from '#lib/server/runtime.ts';
import { listReviewQueue } from '#lib/server/workflow/reviews.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals }) => {
	const { user } = requireActor(locals);

	requirePermission(user, 'review.list', null);

	const { db } = getRuntime();

	return {
		queue: listReviewQueue(db, user),
		languages: listContentLanguages(db)
	};
};
