import { and, desc, eq, inArray, isNotNull, sql, type SQL } from 'drizzle-orm';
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
import { kindOf, ofKind } from '../posts/post-kind';
import type { PostKind } from '../posts/posts.interfaces';
import type {
	MediaFolder,
	MediaUsage,
	MediaUsagePost,
	MediaUsageReference,
	MediaUsageViewer
} from './media-usage.interfaces';

export const MEDIA_FOLDER_LIMIT = 60;

const IS_CURRENT_REVISION = sql`${postRevisions.id} in (${postTranslations.workingRevisionId}, ${postTranslations.pendingRevisionId}, ${postTranslations.liveRevisionId})`;

const POST_LEVEL_PAIRS = sql`
	select ${postGallery.mediaId} as media_id, ${postGallery.postId} as post_id from ${postGallery}
	union
	select ${posts.coverMediaId}, ${posts.id} from ${posts} where ${posts.coverMediaId} is not null`;

const EVERY_PAIR = sql`(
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
	${POST_LEVEL_PAIRS}
)`;

const CURRENT_PAIRS = sql`(
	select ${postRevisionMedia.mediaId} as media_id, ${postTranslations.postId} as post_id
	from ${postRevisionMedia}
	inner join ${postRevisions} on ${postRevisions.id} = ${postRevisionMedia.revisionId}
	inner join ${postTranslations} on ${postTranslations.id} = ${postRevisions.translationId}
	where ${IS_CURRENT_REVISION}
	union
	select ${postRevisions.ogMediaId}, ${postTranslations.postId}
	from ${postRevisions}
	inner join ${postTranslations} on ${postTranslations.id} = ${postRevisions.translationId}
	where ${postRevisions.ogMediaId} is not null and ${IS_CURRENT_REVISION}
	union
	${POST_LEVEL_PAIRS}
)`;

export function usageCondition(usage: MediaUsageFilter, postId: string | null): SQL | undefined {
	if (postId !== null) {
		return sql`${media.id} in (select used.media_id from ${CURRENT_PAIRS} as used where used.post_id = ${postId})`;
	}

	switch (usage) {
		case 'posts':
			return sql`${media.id} in (select used.media_id from ${CURRENT_PAIRS} as used inner join ${posts} on ${posts.id} = used.post_id where ${ofKind('post')})`;
		case 'cards':
			return sql`${media.id} in (select used.media_id from ${CURRENT_PAIRS} as used inner join ${posts} on ${posts.id} = used.post_id where ${ofKind('card')})`;
		case 'pages':
			return sql`${media.id} in (select used.media_id from ${CURRENT_PAIRS} as used inner join ${posts} on ${posts.id} = used.post_id where ${ofKind('page')})`;
		case 'unused':
			return sql`${media.id} not in (select used.media_id from ${EVERY_PAIR} as used)`;
		default:
			return undefined;
	}
}

export function mediaFolders(
	db: DatabaseExecutor,
	viewer: MediaUsageViewer,
	includeOthers: boolean,
	kind: PostKind
): MediaFolder[] {
	const kindCondition = ofKind(kind);
	let mediaOwnerCondition: SQL | undefined = undefined;
	let postOwnerCondition: SQL | undefined = undefined;

	if (!includeOthers) {
		mediaOwnerCondition = eq(media.ownerId, viewer.id);
	}

	if (!viewer.seesEveryPost) {
		postOwnerCondition = eq(posts.ownerId, viewer.id);
	}

	const rows = db
		.select({
			postId: sql<string>`used.post_id`,
			count: sql<number>`count(distinct used.media_id)`
		})
		.from(sql`${CURRENT_PAIRS} as used`)
		.innerJoin(media, sql`${media.id} = used.media_id`)
		.innerJoin(posts, sql`${posts.id} = used.post_id`)
		.where(
			and(eq(media.kind, 'library'), kindCondition, mediaOwnerCondition, postOwnerCondition)
		)
		.groupBy(sql`used.post_id`)
		.orderBy(desc(posts.updatedAt), desc(posts.id))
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
			folders.push({
				postId: row.postId,
				kind: detail.kind,
				title: detail.title,
				cardTypeName: detail.cardTypeName,
				count: row.count
			});
		}
	}

	return folders;
}

export function mediaFolder(
	db: DatabaseExecutor,
	viewer: MediaUsageViewer,
	postId: string
): Omit<MediaFolder, 'count'> | null {
	const detail = postDetails(db, [postId]).get(postId);

	if (detail === undefined || !visibleTo(viewer, detail)) {
		return null;
	}

	return { postId, kind: detail.kind, title: detail.title, cardTypeName: detail.cardTypeName };
}

export function mediaUsages(
	db: DatabaseExecutor,
	viewer: MediaUsageViewer,
	mediaIds: string[]
): Map<string, MediaUsage[]> {
	const result = new Map<string, MediaUsage[]>();

	if (mediaIds.length === 0) {
		return result;
	}

	const references = usageReferences(db, mediaIds);
	const details = postDetails(db, [...new Set(references.map((reference) => reference.postId))]);

	for (const reference of references) {
		const detail = details.get(reference.postId);

		if (detail === undefined || !visibleTo(viewer, detail)) {
			continue;
		}

		const usages = result.get(reference.mediaId) ?? [];
		let usage = usages.find((entry) => entry.postId === reference.postId);

		if (usage === undefined) {
			usage = {
				postId: reference.postId,
				kind: detail.kind,
				title: detail.title,
				cardTypeName: detail.cardTypeName,
				roles: [],
				current: false
			};
			usages.push(usage);
			result.set(reference.mediaId, usages);
		}

		addReference(usage, reference);
	}

	for (const usages of result.values()) {
		for (const usage of usages) {
			usage.roles.sort(
				(first, second) =>
					MEDIA_USAGE_ROLES.indexOf(first) - MEDIA_USAGE_ROLES.indexOf(second)
			);
		}

		usages.sort(
			(first, second) =>
				Number(second.current) - Number(first.current) ||
				first.title.localeCompare(second.title)
		);
	}

	return result;
}

function addReference(usage: MediaUsage, reference: MediaUsageReference): void {
	if (reference.current && !usage.current) {
		usage.current = true;
		usage.roles = [];
	}

	if (reference.current !== usage.current) {
		return;
	}

	if (!usage.roles.includes(reference.role)) {
		usage.roles.push(reference.role);
	}
}

function visibleTo(viewer: MediaUsageViewer, post: MediaUsagePost): boolean {
	return viewer.seesEveryPost || post.ownerId === viewer.id;
}

function usageReferences(db: DatabaseExecutor, mediaIds: string[]): MediaUsageReference[] {
	const current = sql<number>`${IS_CURRENT_REVISION}`;
	const content = db
		.select({
			mediaId: postRevisionMedia.mediaId,
			postId: postTranslations.postId,
			current
		})
		.from(postRevisionMedia)
		.innerJoin(postRevisions, eq(postRevisions.id, postRevisionMedia.revisionId))
		.innerJoin(postTranslations, eq(postTranslations.id, postRevisions.translationId))
		.where(inArray(postRevisionMedia.mediaId, mediaIds))
		.all();
	const social = db
		.select({ mediaId: postRevisions.ogMediaId, postId: postTranslations.postId, current })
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
		references.push({
			mediaId: row.mediaId,
			postId: row.postId,
			role: 'content',
			current: row.current === 1
		});
	}

	for (const row of cover) {
		if (row.mediaId !== null) {
			references.push({
				mediaId: row.mediaId,
				postId: row.postId,
				role: 'cover',
				current: true
			});
		}
	}

	for (const row of social) {
		if (row.mediaId !== null) {
			references.push({
				mediaId: row.mediaId,
				postId: row.postId,
				role: 'social',
				current: row.current === 1
			});
		}
	}

	for (const row of gallery) {
		references.push({
			mediaId: row.mediaId,
			postId: row.postId,
			role: 'gallery',
			current: true
		});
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
		.select({
			id: posts.id,
			ownerId: posts.ownerId,
			cardTypeId: posts.cardTypeId,
			isPage: posts.isPage,
			cardTypeName: cardTypes.name
		})
		.from(posts)
		.leftJoin(cardTypes, eq(cardTypes.id, posts.cardTypeId))
		.where(inArray(posts.id, postIds))
		.all()) {
		details.set(row.id, {
			kind: kindOf(row),
			title: titles.get(row.id) ?? '',
			cardTypeName: row.cardTypeName,
			ownerId: row.ownerId
		});
	}

	return details;
}
