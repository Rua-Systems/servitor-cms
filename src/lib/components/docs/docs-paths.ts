import { resolve } from '$app/paths';
import type { ResolvedPathname } from '$app/types';

export function docsPageHref(slug: string | null): ResolvedPathname {
	if (slug === null) {
		return resolve('docs');
	}

	return resolve(`docs/${slug}`);
}
