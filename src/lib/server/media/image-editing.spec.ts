import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { applyImageEdit, isUnchanged, UNCHANGED_IMAGE } from './image-editing';
import type { ImageEdit } from './image-editing.interfaces';

const RED = { r: 255, g: 0, b: 0 };

const BLUE = { r: 0, g: 0, b: 255 };

async function redLeftBlueRight(): Promise<Buffer> {
	const blue = await sharp({ create: { width: 100, height: 100, channels: 3, background: BLUE } })
		.png()
		.toBuffer();

	return sharp({ create: { width: 200, height: 100, channels: 3, background: RED } })
		.composite([{ input: blue, left: 100, top: 0 }])
		.png()
		.toBuffer();
}

async function edited(edit: Partial<ImageEdit>): Promise<Buffer> {
	const result = await applyImageEdit(await redLeftBlueRight(), { ...UNCHANGED_IMAGE, ...edit });

	if (result.status !== 'edited') {
		throw new Error(`Expected an edited image, got ${result.status}`);
	}

	return result.data;
}

async function pixel(image: Buffer, left: number, top: number): Promise<number[]> {
	const data = await sharp(image)
		.extract({ left, top, width: 1, height: 1 })
		.removeAlpha()
		.raw()
		.toBuffer();

	return [...data];
}

async function size(image: Buffer): Promise<[number, number]> {
	const metadata = await sharp(image).metadata();

	return [metadata.width, metadata.height];
}

describe('applyImageEdit', () => {
	it('mirrors the image', async () => {
		const image = await edited({ flipHorizontal: true });

		expect(await pixel(image, 10, 50)).toEqual([0, 0, 255]);
		expect(await pixel(image, 190, 50)).toEqual([255, 0, 0]);
	});

	it('turns the image clockwise in quarter turns', async () => {
		const image = await edited({ rotation: 90 });

		expect(await size(image)).toEqual([100, 200]);
		expect(await pixel(image, 50, 10)).toEqual([255, 0, 0]);
		expect(await pixel(image, 50, 190)).toEqual([0, 0, 255]);
	});

	it('mirrors first and turns after that', async () => {
		const corners = await Promise.all(
			['#ff0000', '#00ff00', '#0000ff', '#ffffff'].map((background) =>
				sharp({ create: { width: 50, height: 50, channels: 3, background } })
					.png()
					.toBuffer()
			)
		);
		const quadrants = await sharp({
			create: { width: 100, height: 100, channels: 3, background: '#000000' }
		})
			.composite([
				{ input: corners[0], left: 0, top: 0 },
				{ input: corners[1], left: 50, top: 0 },
				{ input: corners[2], left: 0, top: 50 },
				{ input: corners[3], left: 50, top: 50 }
			])
			.png()
			.toBuffer();
		const result = await applyImageEdit(quadrants, {
			...UNCHANGED_IMAGE,
			flipHorizontal: true,
			rotation: 90
		});

		if (result.status !== 'edited') {
			throw new Error(`Expected an edited image, got ${result.status}`);
		}

		expect(await pixel(result.data, 25, 25)).toEqual([255, 255, 255]);
		expect(await pixel(result.data, 75, 25)).toEqual([0, 255, 0]);
		expect(await pixel(result.data, 25, 75)).toEqual([0, 0, 255]);
		expect(await pixel(result.data, 75, 75)).toEqual([255, 0, 0]);
	});

	it('crops a part of the turned image', async () => {
		const image = await edited({
			rotation: 90,
			crop: { left: 0, top: 0.5, width: 0.5, height: 0.5 }
		});

		expect(await size(image)).toEqual([50, 100]);
		expect(await pixel(image, 25, 50)).toEqual([0, 0, 255]);
	});

	it('changes brightness, contrast and saturation and removes color', async () => {
		const darker = await pixel(await edited({ brightness: 0.5 }), 10, 50);
		const gray = await pixel(await edited({ grayscale: true }), 10, 50);
		const pale = await pixel(await edited({ saturation: 0 }), 10, 50);

		expect(darker[0]).toBeLessThan(200);
		expect(new Set(gray).size).toBe(1);
		expect(Math.abs(pale[0] - pale[2])).toBeLessThan(8);
		expect(await size(await edited({ contrast: 1.5 }))).toEqual([200, 100]);
	});

	it('refuses a crop that leaves almost nothing', async () => {
		expect(
			await applyImageEdit(await redLeftBlueRight(), {
				...UNCHANGED_IMAGE,
				crop: { left: 0, top: 0, width: 0.02, height: 0.5 }
			})
		).toEqual({ status: 'too_small' });
	});

	it('reports data that is not an image', async () => {
		expect(await applyImageEdit(Buffer.from('not an image'), UNCHANGED_IMAGE)).toEqual({
			status: 'invalid_image'
		});
	});
});

describe('isUnchanged', () => {
	it('tells an edit that does nothing from one that does', () => {
		expect(isUnchanged(UNCHANGED_IMAGE)).toBe(true);
		expect(isUnchanged({ ...UNCHANGED_IMAGE, rotation: 180 })).toBe(false);
		expect(isUnchanged({ ...UNCHANGED_IMAGE, contrast: 1.1 })).toBe(false);
	});
});
