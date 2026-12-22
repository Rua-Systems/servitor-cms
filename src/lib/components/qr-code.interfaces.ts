import type { QrCodeShape } from '#lib/modules/interfaces/qr-code.interfaces.ts';

export interface QrCodeProps {
	shape: QrCodeShape;
	label: string;
}
