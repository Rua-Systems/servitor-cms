import { pageBySlugEndpoint } from '#lib/server/api/api-endpoints.ts';
import { getRuntime } from '#lib/server/runtime.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = (event) =>
	pageBySlugEndpoint(getRuntime(), event, event.params.lang, event.params.slug);
