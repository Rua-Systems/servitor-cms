import type { MediaEditRotation } from '../../constants/media';

export interface ImageCrop {
	left: number;
	top: number;
	width: number;
	height: number;
}

export interface ImageEdit {
	rotation: MediaEditRotation;
	flipHorizontal: boolean;
	flipVertical: boolean;
	crop: ImageCrop | null;
	brightness: number;
	contrast: number;
	saturation: number;
	grayscale: boolean;
}

export interface RawImage {
	data: Buffer;
	width: number;
	height: number;
	channels: 1 | 2 | 3 | 4;
}

export type ImageEditOutput =
	{ status: 'edited'; data: Buffer } | { status: 'too_small' } | { status: 'invalid_image' };

export type MediaEditResult =
	| { status: 'created'; id: string }
	| { status: 'not_found' }
	| { status: 'animated' }
	| { status: 'unchanged' }
	| { status: 'too_small' }
	| { status: 'invalid_image' }
	| { status: 'too_many_pixels' }
	| { status: 'rate_limited' };
