export interface MediaPickerItem {
	id: string;
	width: number;
	height: number;
	alt: string;
}

export interface MediaPickerPage {
	items: MediaPickerItem[];
	page: number;
	pageCount: number;
}

export interface CropBox {
	left: number;
	top: number;
	width: number;
	height: number;
}

export interface ImageSize {
	width: number;
	height: number;
}

export type CropHandle = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';

export interface CropPoint {
	x: number;
	y: number;
}
