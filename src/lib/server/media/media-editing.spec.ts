import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MEDIA_VARIANTS } from '../../constants/media';
import type { AuthUser } from '../auth/auth';
import { media } from '../db/schema';
import { ensureDefaultContentLanguage } from '../languages/languages';
import { createLogger } from '../logging/logger';
import { animatedGif, imageFile, jpegWithExif } from '../testing/images';
import { createTestRuntime } from '../testing/runtime';
import { UNCHANGED_IMAGE } from './image-editing';
import { editMedia } from './media-editing';
import { deleteMedia, loadMediaItem, updateMediaAltTexts, uploadMedia } from './media-library';

const PASSWORD = 'Kx7-quiet-harbor-19';

let harness: ReturnType<typeof createTestRuntime>;

let owner: AuthUser;

let admin: AuthUser;

beforeEach(async () => {
	harness = createTestRuntime();
	ensureDefaultContentLanguage(harness.runtime.db, harness.runtime.env, createLogger('silent'));
	await harness.createUser({ email: 'owner@example.com', password: PASSWORD });
	await harness.createUser({ email: 'admin@example.com', password: PASSWORD, role: 'admin' });
	owner = (await harness.signIn('owner@example.com', PASSWORD)).actor;
	admin = (await harness.signIn('admin@example.com', PASSWORD)).actor;
});

afterEach(() => {
	harness.dispose();
});

async function upload(data: Buffer, name = 'photo.jpg', type = 'image/jpeg'): Promise<string> {
	const result = await uploadMedia(
		harness.runtime,
		owner,
		imageFile(data, name, type),
		'library'
	);

	if (result.status !== 'uploaded') {
		throw new Error(`Expected the upload to succeed, got ${result.status}`);
	}

	return result.id;
}

describe('editMedia', () => {
	it('saves the edit as a new image and leaves the original as it is', async () => {
		const original = await upload(await jpegWithExif(640, 480));

		updateMediaAltTexts(harness.runtime, owner, original, [
			{ languageCode: 'en', altText: 'A lake' }
		]);

		const result = await editMedia(harness.runtime, owner, original, {
			...UNCHANGED_IMAGE,
			rotation: 90,
			crop: { left: 0, top: 0, width: 0.5, height: 0.5 }
		});

		if (result.status !== 'created') {
			throw new Error(`Expected a new image, got ${result.status}`);
		}

		const edited = loadMediaItem(harness.runtime.db, owner, result.id);
		const source = loadMediaItem(harness.runtime.db, owner, original);

		expect(result.id).not.toBe(original);
		expect([edited?.width, edited?.height]).toEqual([240, 320]);
		expect(edited?.derivedFromId).toBe(original);
		expect(edited?.altTexts).toEqual({ en: 'A lake' });
		expect([source?.width, source?.height]).toEqual([640, 480]);

		for (const variant of MEDIA_VARIANTS) {
			expect(existsSync(join(harness.runtime.media.root, result.id, `${variant}.webp`))).toBe(
				true
			);
		}
	});

	it('keeps the edited image when the original is deleted', async () => {
		const original = await upload(await jpegWithExif(640, 480));
		const result = await editMedia(harness.runtime, owner, original, {
			...UNCHANGED_IMAGE,
			grayscale: true
		});

		if (result.status !== 'created') {
			throw new Error(`Expected a new image, got ${result.status}`);
		}

		expect(await deleteMedia(harness.runtime, owner, original)).toBe('deleted');
		expect(loadMediaItem(harness.runtime.db, owner, result.id)?.derivedFromId).toBeNull();
	});

	it('lets only the owner edit an image', async () => {
		const original = await upload(await jpegWithExif(640, 480));

		await expect(
			editMedia(harness.runtime, admin, original, { ...UNCHANGED_IMAGE, rotation: 180 })
		).rejects.toMatchObject({ status: 403 });
		expect(
			harness.runtime.db.select().from(media).where(eq(media.kind, 'library')).all()
		).toHaveLength(1);
	});

	it('refuses edits that change nothing, animated images and unknown images', async () => {
		const original = await upload(await jpegWithExif(640, 480));
		const animated = await upload(await animatedGif(), 'clip.gif', 'image/gif');

		expect(await editMedia(harness.runtime, owner, original, UNCHANGED_IMAGE)).toEqual({
			status: 'unchanged'
		});
		expect(
			await editMedia(harness.runtime, owner, animated, { ...UNCHANGED_IMAGE, rotation: 90 })
		).toEqual({ status: 'animated' });
		expect(
			await editMedia(harness.runtime, owner, crypto.randomUUID(), {
				...UNCHANGED_IMAGE,
				rotation: 90
			})
		).toEqual({ status: 'not_found' });
	});
});
