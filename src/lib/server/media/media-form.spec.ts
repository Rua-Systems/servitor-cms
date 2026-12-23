import { describe, expect, it } from 'vitest';
import { mediaListParams, readImageEdit, readMediaListFilters } from './media-form';

const PLAIN = { rotation: '0', brightness: '1', contrast: '1', saturation: '1' };

const POST_ID = '0b8f8f52-6f0e-4c58-9a51-6a53a7d4d1b2';

describe('readImageEdit', () => {
	it('reads the turn, the mirrors, the adjustments and the crop', () => {
		expect(
			readImageEdit({
				rotation: '270',
				flipHorizontal: 'on',
				grayscale: 'on',
				brightness: '1.2',
				contrast: '0.8',
				saturation: '0',
				cropLeft: '0.1',
				cropTop: '0.2',
				cropWidth: '0.5',
				cropHeight: '0.25'
			})
		).toEqual({
			rotation: 270,
			flipHorizontal: true,
			flipVertical: false,
			grayscale: true,
			brightness: 1.2,
			contrast: 0.8,
			saturation: 0,
			crop: { left: 0.1, top: 0.2, width: 0.5, height: 0.25 }
		});
	});

	it('treats a crop of the whole image as no crop', () => {
		expect(readImageEdit(PLAIN)?.crop).toBeNull();
		expect(
			readImageEdit({
				...PLAIN,
				cropLeft: '0',
				cropTop: '0',
				cropWidth: '1',
				cropHeight: '1'
			})?.crop
		).toBeNull();
	});

	it('refuses values outside their limits', () => {
		expect(readImageEdit({ ...PLAIN, rotation: '45' })).toBeNull();
		expect(readImageEdit({ ...PLAIN, brightness: '3' })).toBeNull();
		expect(readImageEdit({ ...PLAIN, saturation: '-1' })).toBeNull();
		expect(readImageEdit({ ...PLAIN, flipVertical: 'yes' })).toBeNull();
		expect(
			readImageEdit({
				...PLAIN,
				cropLeft: '0.8',
				cropTop: '0',
				cropWidth: '0.5',
				cropHeight: '1'
			})
		).toBeNull();
		expect(
			readImageEdit({
				...PLAIN,
				cropLeft: '0',
				cropTop: '0',
				cropWidth: '0.001',
				cropHeight: '1'
			})
		).toBeNull();
		expect(readImageEdit({})).toBeNull();
	});
});

describe('the media list filters', () => {
	it('read a usage or one post and fall back to everything', () => {
		expect(readMediaListFilters(new URLSearchParams('usage=cards'))).toEqual({
			usage: 'cards',
			postId: null
		});
		expect(readMediaListFilters(new URLSearchParams(`post=${POST_ID}`)).postId).toBe(POST_ID);
		expect(readMediaListFilters(new URLSearchParams('usage=everything&post=1'))).toEqual({
			usage: 'any',
			postId: null
		});
	});

	it('are written back as query parameters', () => {
		expect(mediaListParams({ usage: 'any', postId: null }, false)).toEqual({});
		expect(mediaListParams({ usage: 'unused', postId: null }, true)).toEqual({
			scope: 'all',
			usage: 'unused'
		});
		expect(mediaListParams({ usage: 'posts', postId: POST_ID }, false)).toEqual({
			post: POST_ID
		});
	});
});
