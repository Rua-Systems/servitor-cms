import { createDraftEndpoint, draftsEndpoint } from '#lib/server/api/api-endpoints.ts';
import { getRuntime } from '#lib/server/runtime.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = (event) => draftsEndpoint(getRuntime(), event);

export const POST: RequestHandler = (event) => createDraftEndpoint(getRuntime(), event);
