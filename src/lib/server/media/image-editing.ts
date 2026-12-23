import sharp, { type Sharp } from 'sharp';
import { MAX_MEDIA_INPUT_PIXELS, MEDIA_EDIT_MIN_SIDE } from '../../constants/media';
import type { ImageCrop, ImageEdit, ImageEditOutput, RawImage } from './image-editing.interfaces';

const CONTRAST_PIVOT = 128;

export const UNCHANGED_IMAGE: ImageEdit = {
	rotation: 0,
	flipHorizontal: false,
	flipVertical: false,
	crop: null,
	brightness: 1,
	contrast: 1,
	saturation: 1,
	grayscale: false
};

export function isUnchanged(edit: ImageEdit): boolean {
	return (
		edit.rotation === 0 &&
		!edit.flipHorizontal &&
		!edit.flipVertical &&
		edit.crop === null &&
		edit.brightness === 1 &&
		edit.contrast === 1 &&
		edit.saturation === 1 &&
		!edit.grayscale
	);
}

export async function applyImageEdit(input: Buffer, edit: ImageEdit): Promise<ImageEditOutput> {
	try {
		const turned = await turn(input, edit);
		const region = cropRegion(turned.width, turned.height, edit.crop);

		if (region.width < MEDIA_EDIT_MIN_SIDE || region.height < MEDIA_EDIT_MIN_SIDE) {
			return { status: 'too_small' };
		}

		const pipeline = sharp(turned.data, {
			raw: { width: turned.width, height: turned.height, channels: turned.channels }
		}).extract(region);

		if (edit.brightness !== 1 || edit.saturation !== 1) {
			pipeline.modulate({ brightness: edit.brightness, saturation: edit.saturation });
		}

		if (edit.contrast !== 1) {
			pipeline.linear(edit.contrast, CONTRAST_PIVOT * (1 - edit.contrast));
		}

		if (edit.grayscale) {
			pipeline.grayscale();
		}

		return { status: 'edited', data: await pipeline.png({ compressionLevel: 1 }).toBuffer() };
	} catch {
		return { status: 'invalid_image' };
	}
}

async function turn(input: Buffer, edit: ImageEdit): Promise<RawImage> {
	const mirrored = sharp(input, { limitInputPixels: MAX_MEDIA_INPUT_PIXELS });

	if (edit.flipVertical) {
		mirrored.flip();
	}

	if (edit.flipHorizontal) {
		mirrored.flop();
	}

	const flat = await rawImage(mirrored);

	if (edit.rotation === 0) {
		return flat;
	}

	return rawImage(
		sharp(flat.data, {
			raw: { width: flat.width, height: flat.height, channels: flat.channels }
		}).rotate(edit.rotation)
	);
}

async function rawImage(pipeline: Sharp): Promise<RawImage> {
	const { data, info } = await pipeline.raw().toBuffer({ resolveWithObject: true });

	return { data, width: info.width, height: info.height, channels: info.channels };
}

function cropRegion(
	width: number,
	height: number,
	crop: ImageCrop | null
): { left: number; top: number; width: number; height: number } {
	if (crop === null) {
		return { left: 0, top: 0, width, height };
	}

	const left = Math.min(width - 1, Math.max(0, Math.round(crop.left * width)));
	const top = Math.min(height - 1, Math.max(0, Math.round(crop.top * height)));

	return {
		left,
		top,
		width: Math.min(width - left, Math.max(1, Math.round(crop.width * width))),
		height: Math.min(height - top, Math.max(1, Math.round(crop.height * height)))
	};
}
