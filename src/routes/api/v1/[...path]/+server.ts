import { apiErrorResponse, notFoundError } from '#lib/server/api/api-errors.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = () => apiErrorResponse(notFoundError());
