import type { CropBox, CropHandle, CropPoint } from '#lib/modules/interfaces/media.interfaces.ts';

export interface ImageEditorProps {
	id: string;
	width: number;
	height: number;
	saving: boolean;
	cancelHref: string;
}

export interface CropRatio {
	id: string;
	label: string;
	value: number | null;
}

export type CropDrag =
	| { kind: 'draw'; anchor: CropPoint }
	| { kind: 'resize'; anchor: CropPoint; handle: CropHandle }
	| { kind: 'move'; origin: CropPoint; start: CropBox };
