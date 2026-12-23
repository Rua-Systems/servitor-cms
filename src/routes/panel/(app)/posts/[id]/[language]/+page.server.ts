import { error, fail, redirect } from '@sveltejs/kit';
import { z } from 'zod';
import { resolve } from '$app/paths';
import { aiTranslationOffered, translateIntoNewLanguage } from '#lib/server/ai/translate-draft.ts';
import { aiFailureView } from '#lib/server/ai/translation-failure.ts';
import { createAuthRequest } from '#lib/server/auth/auth-request.ts';
import { requireActor } from '#lib/server/auth/actor.ts';
import { formCardValues, readRawCardValues } from '#lib/server/cards/card-values.ts';
import { readPageSettings } from '#lib/server/pages/page-form.ts';
import { updatePageSettings } from '#lib/server/pages/pages.ts';
import { findCardDetails, updateCardSettings } from '#lib/server/cards/cards.ts';
import { MAX_CARD_GALLERY_IMAGES } from '#lib/constants/cards.ts';
import { listCategories } from '#lib/server/categories/categories.ts';
import { listSeries } from '#lib/server/series/series.ts';
import { formFields, formList, readFormFields } from '#lib/server/http/form.ts';
import { defaultLanguageCode, listContentLanguages } from '#lib/server/languages/languages.ts';
import { findMedia } from '#lib/server/media/media-library.ts';
import { can, requirePermission } from '#lib/server/permissions/permissions.ts';
import {
	languageParam,
	postIdParam,
	readDraftInput,
	readLanguageCode,
	readPostSettings,
	readScheduledAt
} from '#lib/server/posts/post-form.ts';
import {
	addTranslation,
	deletePost,
	findPost,
	findTranslation,
	listTranslations,
	postSettingsLocked,
	postSubject,
	summarizeTranslations,
	updatePostSettings
} from '#lib/server/posts/posts.ts';
import type { NavigationSection } from '#lib/modules/interfaces/navigation.interfaces.ts';
import type { DraftSaveMode, PostSettingsResult } from '#lib/server/posts/posts.interfaces.ts';
import {
	loadTranslationEditor,
	saveTranslationDraft
} from '#lib/server/posts/translation-drafts.ts';
import { getRuntime } from '#lib/server/runtime.ts';
import {
	publishFromEditor,
	translationWorkflowView,
	unpublishTranslation
} from '#lib/server/workflow/workflow.ts';
import type { Actions, PageServerLoad, RequestEvent } from './$types';

function editablePost(event: Pick<RequestEvent, 'locals' | 'params'>) {
	const { user } = requireActor(event.locals);
	const postId = postIdParam(event.params.id);
	const languageCode = languageParam(event.params.language);
	const post = findPost(getRuntime().db, postId);

	if (post === null) {
		error(404, 'Not found');
	}

	return { user, post, postId, languageCode };
}

const galleryIdsSchema = z.array(z.uuid()).max(MAX_CARD_GALLERY_IMAGES + 1);

function mediaPreview(id: string | null) {
	if (id === null) {
		return null;
	}

	const record = findMedia(getRuntime().db, id);

	if (record === null) {
		return null;
	}

	return { id: record.id, width: record.width, height: record.height };
}

async function saveDraft(event: RequestEvent, mode: DraftSaveMode) {
	const { user, postId, languageCode } = editablePost(event);
	const input = readDraftInput(await readFormFields(event.request));

	if (input === null) {
		return fail(400, { error: 'invalid_input' as const });
	}

	const result = saveTranslationDraft(getRuntime(), user, postId, languageCode, input, mode);

	if (result.status === 'not_found') {
		error(404, 'Not found');
	}

	if (result.status === 'conflict') {
		return fail(409, { error: result.status });
	}

	if (result.status !== 'saved') {
		return fail(400, { error: result.status });
	}

	return {
		saved: {
			mode,
			version: result.version,
			slug: result.slug,
			readingTimeMinutes: result.readingTimeMinutes,
			savedAt: result.savedAt.toISOString(),
			snapshot: result.snapshotId !== null
		}
	};
}

export const load: PageServerLoad = (event) => {
	const { user, post, postId, languageCode } = editablePost(event);
	const runtime = getRuntime();

	if (!can(user, 'post.edit', postSubject(post)) && can(user, 'post.view', postSubject(post))) {
		redirect(303, resolve(`panel/posts/${postId}`));
	}

	requirePermission(user, 'post.edit', postSubject(post));

	const translation = findTranslation(runtime.db, postId, languageCode);

	if (translation === null) {
		error(404, 'Not found');
	}

	const editor = loadTranslationEditor(runtime, user, translation);
	const cardDetails = findCardDetails(runtime.db, post);
	let card = null;

	if (cardDetails !== null) {
		card = {
			type: cardDetails.type,
			values: formCardValues(cardDetails.values),
			gallery: cardDetails.galleryMediaIds
				.map((id) => mediaPreview(id))
				.filter((preview) => preview !== null)
		};
	}

	let navigationSection: NavigationSection = 'posts';

	if (post.cardTypeId !== null) {
		navigationSection = 'cards';
	}

	if (post.isPage) {
		navigationSection = 'pages';
	}

	return {
		navigationSection,
		post: {
			id: post.id,
			categoryId: post.categoryId,
			isPage: post.isPage,
			menuOrder: post.menuOrder,
			seriesId: post.seriesId,
			seriesPosition: post.seriesPosition,
			cover: mediaPreview(post.coverMediaId),
			hiddenByModerator: post.hiddenByModerator,
			hiddenReason: post.hiddenReason,
			settingsLocked: postSettingsLocked(runtime.db, user, postId)
		},
		editor,
		card,
		ogMedia: mediaPreview(editor.draft.ogMediaId),
		aiTranslation: aiTranslationOffered(runtime, post),
		workflow: translationWorkflowView(runtime, user, post, translation),
		translations: summarizeTranslations(runtime.db, listTranslations(runtime.db, [postId])),
		languages: listContentLanguages(runtime.db),
		defaultLanguage: defaultLanguageCode(runtime.db),
		categories: listCategories(runtime.db),
		series: listSeries(runtime.db)
	};
};

export const actions: Actions = {
	autosave: (event) => saveDraft(event, 'autosave'),
	save: (event) => saveDraft(event, 'save'),
	publish: async (event) => {
		const { user, postId, languageCode } = editablePost(event);
		const fields = await readFormFields(event.request);
		const input = readDraftInput(fields);
		const scheduledAt = readScheduledAt(fields.scheduledAt);

		if (input === null) {
			return fail(400, { error: 'invalid_input' as const });
		}

		if (scheduledAt === 'invalid') {
			return fail(400, { error: 'invalid_schedule' as const });
		}

		const result = publishFromEditor(
			getRuntime(),
			createAuthRequest(event),
			user,
			postId,
			languageCode,
			input,
			scheduledAt
		);

		if (result.status === 'not_found') {
			error(404, 'Not found');
		}

		if (result.status === 'conflict') {
			return fail(409, { error: result.status });
		}

		if (result.status !== 'done') {
			return fail(400, { error: result.status });
		}

		return { published: { outcome: result.outcome } };
	},
	unpublish: (event) => {
		const { user, postId, languageCode } = editablePost(event);
		const result = unpublishTranslation(
			getRuntime(),
			createAuthRequest(event),
			user,
			postId,
			languageCode
		);

		if (result === 'not_found') {
			error(404, 'Not found');
		}

		if (result !== 'unpublished') {
			return fail(400, { error: result });
		}

		return { unpublished: true };
	},
	settings: async (event) => {
		const { user, post, postId } = editablePost(event);
		const fields = await readFormFields(event.request);
		let result: PostSettingsResult | 'invalid_input' = 'invalid_input';

		if (post.isPage) {
			const input = readPageSettings(fields);

			if (input !== null) {
				result = updatePageSettings(getRuntime(), user, postId, input);
			}
		} else {
			const input = readPostSettings(fields);

			if (input !== null) {
				result = updatePostSettings(getRuntime(), user, postId, input);
			}
		}

		if (result === 'not_found') {
			error(404, 'Not found');
		}

		if (result !== 'saved') {
			return fail(400, { error: result });
		}

		return { settingsSaved: true };
	},
	cardSettings: async (event) => {
		const { user, postId } = editablePost(event);
		const data = await event.request.formData();
		const gallery = galleryIdsSchema.safeParse(
			formList(data, 'gallery', MAX_CARD_GALLERY_IMAGES + 1)
		);

		if (!gallery.success) {
			return fail(400, { error: 'invalid_input' as const, cardForm: true });
		}

		const result = updateCardSettings(getRuntime(), user, postId, {
			values: readRawCardValues(formFields(data)),
			galleryMediaIds: gallery.data
		});

		if (result.status === 'not_found') {
			error(404, 'Not found');
		}

		if (result.status === 'invalid_card_value') {
			return fail(400, { error: result.status, cardField: result.key, cardForm: true });
		}

		if (result.status !== 'saved') {
			return fail(400, { error: result.status, cardForm: true });
		}

		return { cardSettingsSaved: true };
	},
	addTranslation: async (event) => {
		const { user, postId } = editablePost(event);
		const languageCode = readLanguageCode((await readFormFields(event.request)).languageCode);

		if (languageCode === null) {
			return fail(400, { error: 'unknown_language' as const });
		}

		const result = addTranslation(getRuntime(), user, postId, languageCode);

		if (result.status === 'not_found') {
			error(404, 'Not found');
		}

		if (result.status !== 'added') {
			return fail(400, { error: result.status });
		}

		redirect(303, resolve(`panel/posts/${postId}/${result.languageCode}`));
	},
	translate: async (event) => {
		const { user, postId, languageCode } = editablePost(event);
		const target = readLanguageCode((await readFormFields(event.request)).languageCode);

		if (target === null) {
			return fail(400, { error: 'unknown_language' as const });
		}

		const result = await translateIntoNewLanguage(
			getRuntime(),
			createAuthRequest(event),
			user,
			postId,
			languageCode,
			target
		);

		if (result.status === 'translated') {
			redirect(303, resolve(`panel/posts/${postId}/${result.languageCode}`));
		}

		if (result.status === 'not_found') {
			error(404, 'Not found');
		}

		return fail(400, aiFailureView(result, user.role === 'founder'));
	},
	delete: (event) => {
		const { user, post, postId } = editablePost(event);
		const result = deletePost(getRuntime(), createAuthRequest(event), user, postId);

		if (result === 'not_found') {
			error(404, 'Not found');
		}

		if (post.cardTypeId !== null) {
			redirect(303, resolve('panel/cards'));
		}

		if (post.isPage) {
			redirect(303, resolve('panel/pages'));
		}

		redirect(303, resolve('panel/posts'));
	}
};
