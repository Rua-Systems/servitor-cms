import { eq } from 'drizzle-orm';
import type { AuthUser } from '../auth/auth';
import { media, mediaAltTexts } from '../db/schema';
import { requirePermission } from '../permissions/permissions';
import type { Runtime } from '../runtime.interfaces';
import { RATE_LIMIT_RULES } from '../security/rate-limiter';
import { reportSecurityEvent } from '../security/security-events';
import { applyImageEdit, isUnchanged } from './image-editing';
import type { ImageEdit, MediaEditResult } from './image-editing.interfaces';
import { processImage } from './image-processing';

export async function editMedia(
	runtime: Runtime,
	actor: AuthUser,
	id: string,
	edit: ImageEdit
): Promise<MediaEditResult> {
	const source = runtime.db
		.select({ ownerId: media.ownerId, kind: media.kind, animated: media.animated })
		.from(media)
		.where(eq(media.id, id))
		.get();

	if (source === undefined || source.kind !== 'library') {
		return { status: 'not_found' };
	}

	requirePermission(actor, 'media.edit', { ownerId: source.ownerId });

	if (source.animated) {
		return { status: 'animated' };
	}

	if (isUnchanged(edit)) {
		return { status: 'unchanged' };
	}

	if (
		!runtime.rateLimiter.consume(`media-upload:user:${actor.id}`, RATE_LIMIT_RULES.mediaUpload)
			.allowed
	) {
		reportSecurityEvent({ type: 'rate_limited', limit: 'media_upload', userId: actor.id });

		return { status: 'rate_limited' };
	}

	const original = await runtime.media.read(id, 'full');

	if (original === null) {
		return { status: 'not_found' };
	}

	const edited = await applyImageEdit(original, edit);

	if (edited.status !== 'edited') {
		return { status: edited.status };
	}

	const processed = await processImage(edited.data, 'png', { square: false });

	if (processed.status !== 'processed') {
		return { status: processed.status };
	}

	const editedId = crypto.randomUUID();

	await runtime.media.save(editedId, processed.image.variants);

	try {
		runtime.db.transaction((tx) => {
			tx.insert(media)
				.values({
					id: editedId,
					ownerId: actor.id,
					kind: 'library',
					sourceFormat: 'webp',
					animated: false,
					width: processed.image.width,
					height: processed.image.height,
					byteSize: processed.image.byteSize,
					derivedFromId: id
				})
				.run();

			for (const row of tx
				.select()
				.from(mediaAltTexts)
				.where(eq(mediaAltTexts.mediaId, id))
				.all()) {
				tx.insert(mediaAltTexts)
					.values({
						mediaId: editedId,
						languageCode: row.languageCode,
						altText: row.altText
					})
					.run();
			}
		});
	} catch (error) {
		await runtime.media.remove(editedId);

		throw error;
	}

	return { status: 'created', id: editedId };
}
