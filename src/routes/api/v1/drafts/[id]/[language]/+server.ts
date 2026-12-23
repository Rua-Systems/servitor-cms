import { saveDraftEndpoint } from '#lib/server/api/api-endpoints.ts';
import { getRuntime } from '#lib/server/runtime.ts';
import type { RequestHandler } from './$types';

export const PUT: RequestHandler = (event) =>
	saveDraftEndpoint(getRuntime(), event, event.params.id, event.params.language);
