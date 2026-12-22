import { and, desc, eq, inArray, isNotNull, isNull, sql, type SQL } from 'drizzle-orm';
import { MEDIA_USAGE_ROLES, type MediaUsageFilter } from '../../constants/media';
import type { DatabaseExecutor } from '../db';
import {
	cardTypes,
	media,
	postGallery,
	postRevisionMedia,
	postRevisions,
	posts,
	postTranslations
} from '../db/schema';
import { listTranslations, summarizeTranslations } from '../posts/posts';
import type { PostKind } from '../posts/posts.interfaces';
import type {
	MediaFolder,
	MediaUsage,
	MediaUsagePost,
	MediaUsageReference
} from './media-usage.interfaces';

const USED_PAIRS = sql`(
	select ${postRevisionMedia.mediaId} as media_id, ${postTranslations.postId} as post_id
	from ${postRevisionMedia}
	inner join ${postRevisions} on ${postRevisions.id} = ${postRevisionMedia.revisionId}
	inner join ${postTranslations} on ${postTranslations.id} = ${postRevisions.translationId}
	union
	select ${postRevisions.ogMediaId}, ${postTranslations.postId}
	from ${postRevisions}
	inner join ${postTranslations} on ${postTranslations.id} = ${postRevisions.translationId}
	where ${postRevisions.ogMediaId} is not null
	union
	select ${postGallery.mediaId}, ${postGallery.postId} from ${postGallery}
	union
	select ${posts.coverMediaId}, ${posts.id} from ${posts} where ${posts.coverMediaId} is not null
)`;

export function usageCondition(usage: MediaUsageFilter, postId: string | null): SQL | undefined {
	if (postId !== null) {
		return sql`${media.id} in (select used.media_id from ${USED_PAIRS} as used where used.post_id = ${postId})`;
	}

	switch (usage) {
		case 'posts':
			return sql`${media.id} in (select used.media_id from ${USED_PAIRS} as used inner join ${posts} on ${posts.id} = used.post_id where ${posts.cardTypeId} is null)`;
		case 'cards':
			return sql`${media.id} in (select used.media_id from ${USED_PAIRS} as used inner join ${posts} on ${posts.id} = used.post_id where ${posts.cardTypeId} is not null)`;
		case 'unused':
			return sql`${media.id} not in (select used.media_id from ${USED_PAIRS} as used)`;
		default:
			return undefined;
	}
}

const MEDIA_FOLDER_LIMIT = 60;

export function mediaFolders(
	db: DatabaseExecutor,
	ownerId: string | null,
	kind: PostKind
): MediaFolder[] {
	let kindCondition = isNull(posts.cardTypeId);
	let ownerCondition: SQL | undefined = undefined;

	if (kind === 'card') {
		kindCondition = isNotNull(posts.cardTypeId);
	}

	if (ownerId !== null) {
		ownerCondition = eq(media.ownerId, ownerId);
	}

	const rows = db
		.select({
			postId: sql<string>`used.post_id`,
			count: sql<number>`count(distinct used.media_id)`
		})
		.from(sql`${USED_PAIRS} as used`)
		.innerJoin(media, sql`${media.id} = used.media_id`)
		.innerJoin(posts, sql`${posts.id} = used.post_id`)
		.where(and(eq(media.kind, 'library'), kindCondition, ownerCondition))
		.groupBy(sql`used.post_id`)
		.orderBy(desc(posts.updatedAt))
		.limit(MEDIA_FOLDER_LIMIT)
		.all();
	const details = postDetails(
		db,
		rows.map((row) => row.postId)
	);
	const folders: MediaFolder[] = [];

	for (const row of rows) {
		const detail = details.get(row.postId);

		if (detail !== undefined) {
			folders.push({ postId: row.postId, count: row.count, ...detail });
		}
	}

	return folders;
}

export function mediaUsages(db: DatabaseExecutor, mediaIds: string[]): Map<string, MediaUsage[]> {
	const result = new Map<string, MediaUsage[]>();

	if (mediaIds.length === 0) {
		return result;
	}

	const references = usageReferences(db, mediaIds);
	const details = postDetails(db, [...new Set(references.map((reference) => reference.postId))]);

	for (const reference of references) {
		const detail = details.get(reference.postId);

		if (detail === undefined) {
			continue;
		}

		const usages = result.get(reference.mediaId) ?? [];
		let usage = usages.find((entry) => entry.postId === reference.postId);

		if (usage === undefined) {
			usage = { postId: reference.postId, ...detail, roles: [] };
			usages.push(usage);
			result.set(reference.mediaId, usages);
		}

		if (!usage.roles.includes(reference.role)) {
			usage.roles.push(reference.role);
		}
	}

	for (const usages of result.values()) {
		for (const usage of usages) {
			usage.roles.sort(
				(first, second) =>
					MEDIA_USAGE_ROLES.indexOf(first) - MEDIA_USAGE_ROLES.indexOf(second)
			);
		}

		usages.sort((first, second) => first.title.localeCompare(second.title));
	}

	return result;
}

function usageReferences(db: DatabaseExecutor, mediaIds: string[]): MediaUsageReference[] {
	const content = db
		.select({ mediaId: postRevisionMedia.mediaId, postId: postTranslations.postId })
		.from(postRevisionMedia)
		.innerJoin(postRevisions, eq(postRevisions.id, postRevisionMedia.revisionId))
		.innerJoin(postTranslations, eq(postTranslations.id, postRevisions.translationId))
		.where(inArray(postRevisionMedia.mediaId, mediaIds))
		.all();
	const social = db
		.select({ mediaId: postRevisions.ogMediaId, postId: postTranslations.postId })
		.from(postRevisions)
		.innerJoin(postTranslations, eq(postTranslations.id, postRevisions.translationId))
		.where(and(isNotNull(postRevisions.ogMediaId), inArray(postRevisions.ogMediaId, mediaIds)))
		.all();
	const gallery = db
		.select({ mediaId: postGallery.mediaId, postId: postGallery.postId })
		.from(postGallery)
		.where(inArray(postGallery.mediaId, mediaIds))
		.all();
	const cover = db
		.select({ mediaId: posts.coverMediaId, postId: posts.id })
		.from(posts)
		.where(and(isNotNull(posts.coverMediaId), inArray(posts.coverMediaId, mediaIds)))
		.all();
	const references: MediaUsageReference[] = [];

	for (const row of content) {
		references.push({ mediaId: row.mediaId, postId: row.postId, role: 'content' });
	}

	for (const row of cover) {
		if (row.mediaId !== null) {
			references.push({ mediaId: row.mediaId, postId: row.postId, role: 'cover' });
		}
	}

	for (const row of social) {
		if (row.mediaId !== null) {
			references.push({ mediaId: row.mediaId, postId: row.postId, role: 'social' });
		}
	}

	for (const row of gallery) {
		references.push({ mediaId: row.mediaId, postId: row.postId, role: 'gallery' });
	}

	return references;
}

function postDetails(db: DatabaseExecutor, postIds: string[]): Map<string, MediaUsagePost> {
	const details = new Map<string, MediaUsagePost>();

	if (postIds.length === 0) {
		return details;
	}

	const translations = listTranslations(db, postIds);
	const titles = new Map<string, string>();

	summarizeTranslations(db, translations).forEach((summary, index) => {
		const postId = translations[index].postId;

		if (!titles.has(postId) || titles.get(postId) === '') {
			titles.set(postId, summary.title);
		}
	});

	for (const row of db
		.select({ id: posts.id, cardTypeId: posts.cardTypeId, cardTypeName: cardTypes.name })
		.from(posts)
		.leftJoin(cardTypes, eq(cardTypes.id, posts.cardTypeId))
		.where(inArray(posts.id, postIds))
		.all()) {
		let kind: PostKind = 'post';

		if (row.cardTypeId !== null) {
			kind = 'card';
		}

		details.set(row.id, {
			kind,
			title: titles.get(row.id) ?? '',
			cardTypeName: row.cardTypeName
		});
	}

	return details;
}
