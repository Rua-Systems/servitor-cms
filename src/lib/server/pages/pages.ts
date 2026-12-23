import { eq } from 'drizzle-orm';
import type { AuthUser } from '../auth/auth';
import { posts } from '../db/schema';
import { publishesDirectly, requirePermission } from '../permissions/permissions';
import {
	createTranslationRow,
	findPost,
	hasLiveTranslation,
	isEnabledLanguage,
	postSubject,
	updatePostSettings
} from '../posts/posts';
import type { PostCreateResult, PostSettingsResult } from '../posts/posts.interfaces';
import type { Runtime } from '../runtime.interfaces';
import type { PageSettingsInput } from './pages.interfaces';

export function createPage(
	runtime: Runtime,
	actor: AuthUser,
	languageCode: string
): PostCreateResult {
	requirePermission(actor, 'page.create', null);

	if (!isEnabledLanguage(runtime.db, languageCode)) {
		return { status: 'unknown_language' };
	}

	const postId = crypto.randomUUID();

	runtime.db.transaction((tx) => {
		tx.insert(posts).values({ id: postId, ownerId: actor.id, isPage: true }).run();
		createTranslationRow(tx, postId, languageCode, actor.id);
	});

	return { status: 'created', postId, languageCode };
}

export function updatePageSettings(
	runtime: Runtime,
	actor: AuthUser,
	postId: string,
	input: PageSettingsInput
): PostSettingsResult {
	const post = findPost(runtime.db, postId);

	if (post === null || !post.isPage) {
		return 'not_found';
	}

	requirePermission(actor, 'post.edit', postSubject(post));

	if (
		input.menuOrder !== post.menuOrder &&
		!publishesDirectly(actor) &&
		hasLiveTranslation(runtime.db, postId)
	) {
		return 'locked';
	}

	const result = updatePostSettings(runtime, actor, postId, {
		categoryId: null,
		coverMediaId: input.coverMediaId
	});

	if (result !== 'saved') {
		return result;
	}

	runtime.db.update(posts).set({ menuOrder: input.menuOrder }).where(eq(posts.id, postId)).run();

	return 'saved';
}
