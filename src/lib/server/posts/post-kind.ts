import { and, eq, isNotNull, isNull, type SQL } from 'drizzle-orm';
import { posts } from '../db/schema';
import type { PostKind, PostKindSource } from './posts.interfaces';

export function kindOf(post: PostKindSource): PostKind {
	if (post.isPage) {
		return 'page';
	}

	if (post.cardTypeId !== null) {
		return 'card';
	}

	return 'post';
}

export function ofKind(kind: PostKind): SQL {
	if (kind === 'page') {
		return eq(posts.isPage, true);
	}

	if (kind === 'card') {
		return isNotNull(posts.cardTypeId);
	}

	const rule = and(isNull(posts.cardTypeId), eq(posts.isPage, false));

	if (rule === undefined) {
		throw new Error('The rule for the kind of a post is empty');
	}

	return rule;
}
