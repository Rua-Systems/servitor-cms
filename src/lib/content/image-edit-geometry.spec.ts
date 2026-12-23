import { describe, expect, it } from 'vitest';
import {
	anchoredCrop,
	clampCrop,
	croppedSize,
	cropFromCorners,
	fitCropToRatio,
	isWholeImage,
	mirrorCrop,
	moveCrop,
	oppositeCorner,
	turnCrop,
	turnedSize,
	turnRotation,
	WHOLE_IMAGE
} from './image-edit-geometry';

const CORNER = { left: 0.1, top: 0.2, width: 0.3, height: 0.4 };

describe('turning', () => {
	it('swaps the sides on a quarter turn only', () => {
		expect(turnedSize({ width: 400, height: 300 }, 90)).toEqual({ width: 300, height: 400 });
		expect(turnedSize({ width: 400, height: 300 }, 180)).toEqual({ width: 400, height: 300 });
	});

	it('steps through the quarter turns in both directions', () => {
		expect(turnRotation(270, true)).toBe(0);
		expect(turnRotation(0, false)).toBe(270);
		expect(turnRotation(90, true)).toBe(180);
	});

	it('keeps the chosen part under the crop when the image turns', () => {
		expect(turnCrop(CORNER, true)).toEqual({ left: 0.4, top: 0.1, width: 0.4, height: 0.3 });
		expect(turnCrop(turnCrop(CORNER, true), false)).toEqual(CORNER);
		expect(turnCrop(turnCrop(turnCrop(turnCrop(CORNER, true), true), true), true)).toEqual(
			CORNER
		);
	});

	it('keeps the chosen part under the crop when the image is mirrored', () => {
		expect(mirrorCrop(CORNER, true)).toEqual({ ...CORNER, left: 0.6 });
		expect(mirrorCrop(CORNER, false)).toEqual({ ...CORNER, top: 0.4 });
	});
});

describe('cropping', () => {
	it('knows the whole image', () => {
		expect(isWholeImage(WHOLE_IMAGE)).toBe(true);
		expect(isWholeImage(CORNER)).toBe(false);
	});

	it('keeps a crop inside the image and above the smallest size', () => {
		expect(clampCrop({ left: 0.9, top: -0.2, width: 0.5, height: 0 })).toEqual({
			left: 0.5,
			top: 0,
			width: 0.5,
			height: 0.02
		});
	});

	it('spans two corners in any order', () => {
		expect(cropFromCorners({ x: 0.8, y: 0.7 }, { x: 0.2, y: 0.1 })).toEqual({
			left: 0.2,
			top: 0.1,
			width: 0.6,
			height: 0.6
		});
	});

	it('finds the corner that stays in place while another one is dragged', () => {
		expect(oppositeCorner(CORNER, 'top-left')).toEqual({ x: 0.4, y: 0.6 });
		expect(oppositeCorner(CORNER, 'bottom-right')).toEqual({ x: 0.1, y: 0.2 });
	});

	it('moves a crop without letting it leave the image', () => {
		expect(moveCrop(CORNER, 0.9, 0.1)).toEqual({
			left: 0.7,
			top: 0.3,
			width: 0.3,
			height: 0.4
		});
	});

	it('gives a crop a fixed shape around its middle', () => {
		const square = fitCropToRatio(WHOLE_IMAGE, { width: 400, height: 200 }, 1);

		expect(square).toEqual({ left: 0.25, top: 0, width: 0.5, height: 1 });
		expect(croppedSize({ width: 400, height: 200 }, square)).toEqual({
			width: 200,
			height: 200
		});
		expect(fitCropToRatio(CORNER, { width: 400, height: 200 }, null)).toEqual(CORNER);
	});

	it('draws a crop of a fixed shape from an anchor and stops at the edge', () => {
		const size = { width: 400, height: 200 };

		expect(anchoredCrop({ x: 0.5, y: 0.5 }, { x: 0.75, y: 0.9 }, size, 1)).toEqual({
			left: 0.5,
			top: 0.5,
			width: 0.25,
			height: 0.5
		});
		expect(anchoredCrop({ x: 0.5, y: 0.5 }, { x: 0, y: 0 }, size, 1)).toEqual({
			left: 0.25,
			top: 0,
			width: 0.25,
			height: 0.5
		});
		expect(anchoredCrop({ x: 0.1, y: 0.1 }, { x: 0.6, y: 0.3 }, size, null)).toEqual({
			left: 0.1,
			top: 0.1,
			width: 0.5,
			height: 0.2
		});
	});
});
