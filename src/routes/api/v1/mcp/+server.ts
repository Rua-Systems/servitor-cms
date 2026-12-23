import { mcpEndpoint } from '#lib/server/mcp/mcp-server.ts';
import { getRuntime } from '#lib/server/runtime.ts';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = (event) => mcpEndpoint(getRuntime(), event);
