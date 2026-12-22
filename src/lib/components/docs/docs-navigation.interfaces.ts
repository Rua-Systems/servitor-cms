import type { DocsSection } from '#lib/modules/interfaces/docs.interfaces.ts';

export interface DocsNavigationProps {
	sections: DocsSection[];
	currentSlug: string | null;
}
