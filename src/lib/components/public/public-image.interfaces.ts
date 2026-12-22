import type { PublicImage } from '#lib/modules/interfaces/public.interfaces.ts';

export interface PublicImageProps {
	image: PublicImage;
	loading?: 'lazy' | 'eager';
	class?: string;
}
