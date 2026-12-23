import type { Reroute } from '@sveltejs/kit/hooks';
import { defineCustomClientStrategy, deLocalizeUrl } from '#lib/paraglide/runtime.js';

defineCustomClientStrategy('custom-document', {
	getLocale: () => {
		if (typeof document === 'undefined') {
			return undefined;
		}

		return document.documentElement.lang || undefined;
	},
	setLocale: (locale) => {
		document.documentElement.lang = locale;
	}
});

export const reroute: Reroute = (request) => deLocalizeUrl(request.url).pathname;
