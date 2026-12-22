import {
	MEDIA_EDIT_MIN_CROP,
	MEDIA_EDIT_ROTATIONS,
	type MediaEditRotation
} from '#lib/constants/media.ts';
import type {
	CropBox,
	CropHandle,
	CropPoint,
	ImageSize
} from '#lib/modules/interfaces/media.interfaces.ts';

const QUARTER_TURN = 90;

const HALF_TURN = 180;

const FULL_TURN = 360;

export const WHOLE_IMAGE: CropBox = { left: 0, top: 0, width: 1, height: 1 };

export function isWholeImage(crop: CropBox): boolean {
	return crop.left === 0 && crop.top === 0 && crop.width === 1 && crop.height === 1;
}

export function turnedSize(size: ImageSize, rotation: MediaEditRotation): ImageSize {
	if (rotation % HALF_TURN === QUARTER_TURN) {
		return { width: size.height, height: size.width };
	}

	return size;
}

export function turnRotation(rotation: MediaEditRotation, clockwise: boolean): MediaEditRotation {
	let next = (rotation + QUARTER_TURN) % FULL_TURN;

	if (!clockwise) {
		next = (rotation + FULL_TURN - QUARTER_TURN) % FULL_TURN;
	}

	return MEDIA_EDIT_ROTATIONS.find((candidate) => candidate === next) ?? 0;
}

export function turnCrop(crop: CropBox, clockwise: boolean): CropBox {
	if (clockwise) {
		return {
			left: clean(1 - crop.top - crop.height),
			top: crop.left,
			width: crop.height,
			height: crop.width
		};
	}

	return {
		left: crop.top,
		top: clean(1 - crop.left - crop.width),
		width: crop.height,
		height: crop.width
	};
}

export function mirrorCrop(crop: CropBox, horizontal: boolean): CropBox {
	if (horizontal) {
		return { ...crop, left: clean(1 - crop.left - crop.width) };
	}

	return { ...crop, top: clean(1 - crop.top - crop.height) };
}

export function clampCrop(crop: CropBox): CropBox {
	const width = clean(Math.min(1, Math.max(MEDIA_EDIT_MIN_CROP, crop.width)));
	const height = clean(Math.min(1, Math.max(MEDIA_EDIT_MIN_CROP, crop.height)));

	return {
		left: clean(Math.min(1 - width, Math.max(0, crop.left))),
		top: clean(Math.min(1 - height, Math.max(0, crop.top))),
		width,
		height
	};
}

export function cropFromCorners(first: CropPoint, second: CropPoint): CropBox {
	return clampCrop({
		left: Math.min(first.x, second.x),
		top: Math.min(first.y, second.y),
		width: Math.abs(first.x - second.x),
		height: Math.abs(first.y - second.y)
	});
}

export function oppositeCorner(crop: CropBox, handle: CropHandle): CropPoint {
	const point = { x: crop.left, y: crop.top };

	if (handle === 'top-left' || handle === 'bottom-left') {
		point.x = clean(crop.left + crop.width);
	}

	if (handle === 'top-left' || handle === 'top-right') {
		point.y = clean(crop.top + crop.height);
	}

	return point;
}

export function moveCrop(crop: CropBox, deltaX: number, deltaY: number): CropBox {
	return clampCrop({ ...crop, left: crop.left + deltaX, top: crop.top + deltaY });
}

export function fitCropToRatio(crop: CropBox, size: ImageSize, ratio: number | null): CropBox {
	if (ratio === null) {
		return clampCrop(crop);
	}

	const fractionRatio = (ratio * size.height) / size.width;
	let width = crop.width;
	let height = width / fractionRatio;

	if (height > 1) {
		height = 1;
		width = fractionRatio;
	}

	if (width > 1) {
		width = 1;
		height = 1 / fractionRatio;
	}

	return clampCrop({
		left: crop.left + (crop.width - width) / 2,
		top: crop.top + (crop.height - height) / 2,
		width,
		height
	});
}

export function anchoredCrop(
	anchor: CropPoint,
	pointer: CropPoint,
	size: ImageSize,
	ratio: number | null
): CropBox {
	if (ratio === null) {
		return cropFromCorners(anchor, pointer);
	}

	const fractionRatio = (ratio * size.height) / size.width;
	const roomX = roomFrom(anchor.x, pointer.x);
	const roomY = roomFrom(anchor.y, pointer.y);
	let width = Math.min(Math.abs(pointer.x - anchor.x), roomX);
	let height = width / fractionRatio;

	if (height > roomY) {
		height = roomY;
		width = height * fractionRatio;
	}

	const corner = { x: anchor.x + width, y: anchor.y + height };

	if (pointer.x < anchor.x) {
		corner.x = anchor.x - width;
	}

	if (pointer.y < anchor.y) {
		corner.y = anchor.y - height;
	}

	return cropFromCorners(anchor, corner);
}

export function croppedSize(size: ImageSize, crop: CropBox): ImageSize {
	return {
		width: Math.max(1, Math.round(crop.width * size.width)),
		height: Math.max(1, Math.round(crop.height * size.height))
	};
}

function roomFrom(anchor: number, pointer: number): number {
	if (pointer < anchor) {
		return anchor;
	}

	return 1 - anchor;
}

function clean(value: number): number {
	return Math.round(value * 1_000_000) / 1_000_000;
}
