import { fail } from '@sveltejs/kit';
import { requireActor } from '#lib/server/auth/actor.ts';
import { defaultLanguageCode } from '#lib/server/languages/languages.ts';
import {
	mediaListParams,
	readMediaListFilters,
	readPageNumber
} from '#lib/server/media/media-form.ts';
import {
	findMediaFolder,
	listMedia,
	listMediaFolders,
	uploadMedia
} from '#lib/server/media/media-library.ts';
import type { MediaFolder } from '#lib/server/media/media-usage.interfaces.ts';
import { MEDIA_FOLDER_LIMIT } from '#lib/server/media/media-usage.ts';
import { can, requirePermission } from '#lib/server/permissions/permissions.ts';
import { getRuntime } from '#lib/server/runtime.ts';
import type { Actions, PageServerLoad, RequestEvent } from './$types';

function libraryUser(event: Pick<RequestEvent, 'locals'>) {
	const { user } = requireActor(event.locals);

	requirePermission(user, 'media.upload', null);

	return user;
}

export const load: PageServerLoad = (event) => {
	const user = libraryUser(event);
	const { db } = getRuntime();
	const canListAll = can(user, 'media.list_all', null);
	const showAll = canListAll && event.url.searchParams.get('scope') === 'all';
	const filters = readMediaListFilters(event.url.searchParams);
	let folder: Omit<MediaFolder, 'count'> | null = null;
	let folders: MediaFolder[] = [];

	if (filters.postId !== null) {
		folder = findMediaFolder(db, user, filters.postId);
	}

	if (filters.postId !== null && folder === null) {
		filters.postId = null;
	}

	if (filters.postId === null && filters.usage === 'posts') {
		folders = listMediaFolders(db, user, showAll, 'post');
	}

	if (filters.postId === null && filters.usage === 'cards') {
		folders = listMediaFolders(db, user, showAll, 'card');
	}

	if (filters.postId === null && filters.usage === 'pages') {
		folders = listMediaFolders(db, user, showAll, 'page');
	}

	return {
		library: listMedia(
			db,
			user,
			showAll,
			filters,
			readPageNumber(event.url.searchParams.get('page'))
		),
		filters,
		folder,
		folders,
		foldersCut: folders.length >= MEDIA_FOLDER_LIMIT,
		showAll,
		canListAll,
		listParams: mediaListParams(filters, showAll),
		defaultLanguage: defaultLanguageCode(db)
	};
};

export const actions: Actions = {
	upload: async (event) => {
		const user = libraryUser(event);
		const file = (await event.request.formData()).get('file');

		if (!(file instanceof File)) {
			return fail(400, { error: 'empty' as const });
		}

		const result = await uploadMedia(getRuntime(), user, file, 'library');

		if (result.status !== 'uploaded') {
			return fail(400, { error: result.status });
		}

		return { uploaded: result.id };
	}
};
