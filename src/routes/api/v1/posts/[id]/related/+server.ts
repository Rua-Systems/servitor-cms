import { relatedPostsEndpoint } from '#lib/server/api/api-endpoints.ts';
import { getRuntime } from '#lib/server/runtime.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = (event) =>
	relatedPostsEndpoint(getRuntime(), event, event.params.id);
