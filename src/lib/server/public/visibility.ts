import { and, eq, inArray, isNotNull, or, type SQL } from 'drizzle-orm';
import { ofKind } from '../posts/post-kind';
import type { PostKind } from '../posts/posts.interfaces';
import type { DatabaseExecutor } from '../db';
import { contentLanguages, postTranslations, posts } from '../db/schema';

function visibilityRule(kind: PostKind): SQL {
	const rule = and(
		ofKind(kind),
		eq(posts.hiddenByModerator, false),
		eq(postTranslations.status, 'published'),
		isNotNull(postTranslations.liveRevisionId),
		eq(contentLanguages.enabled, true)
	);

	if (rule === undefined) {
		throw new Error('The public visibility rule is empty');
	}

	return rule;
}

export function publiclyReadable(db: DatabaseExecutor): SQL {
	const rule = or(publiclyVisible(db, 'post'), publiclyVisible(db, 'page'));

	if (rule === undefined) {
		throw new Error('The rule for what the public site shows is empty');
	}

	return rule;
}

export function publiclyVisible(db: DatabaseExecutor, kind: PostKind = 'post'): SQL {
	const visible = db
		.select({ id: postTranslations.id })
		.from(postTranslations)
		.innerJoin(posts, eq(posts.id, postTranslations.postId))
		.innerJoin(contentLanguages, eq(contentLanguages.code, postTranslations.languageCode))
		.where(visibilityRule(kind));

	return inArray(postTranslations.id, visible);
}
