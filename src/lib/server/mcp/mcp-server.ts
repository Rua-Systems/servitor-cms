import type { RequestEvent } from '@sveltejs/kit';
import { version } from '../../../../package.json';
import {
	JSON_RPC_ERRORS,
	MCP_INSTRUCTIONS,
	MCP_LATEST_PROTOCOL_VERSION,
	MCP_PROTOCOL_VERSIONS,
	MCP_SERVER_NAME,
	MCP_SERVER_TITLE
} from '../../constants/mcp';
import { ApiError, apiErrorResponse } from '../api/api-errors';
import { handleApiCall } from '../api/api-handler';
import { apiPrivateJson } from '../api/api-response';
import type { ApiRequestContext } from '../api/api.interfaces';
import { isAllowedOrigin } from '../api/cors';
import type { Runtime } from '../runtime.interfaces';
import { MCP_TOOLS } from './mcp-tools';
import type { JsonRpcId, JsonRpcRequest, McpToolResult } from './mcp.interfaces';

type McpEvent = Pick<RequestEvent, 'request' | 'url' | 'locals'>;

const SUPPORTED_VERSIONS: readonly string[] = MCP_PROTOCOL_VERSIONS;

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function rpcError(
	id: JsonRpcId | null,
	code: number,
	message: string,
	status: number,
	headers: Headers,
	data?: object
): Response {
	return apiPrivateJson({ jsonrpc: '2.0', id, error: { code, message, data } }, status, headers);
}

function rpcResult(id: JsonRpcId, result: object, headers: Headers): Response {
	return apiPrivateJson({ jsonrpc: '2.0', id, result }, 200, headers);
}

function negotiatedVersion(params: Record<string, unknown>): string {
	const requested = params.protocolVersion;

	if (typeof requested === 'string' && SUPPORTED_VERSIONS.includes(requested)) {
		return requested;
	}

	return MCP_LATEST_PROTOCOL_VERSION;
}

function listedTools(context: ApiRequestContext): object[] {
	return MCP_TOOLS.filter((tool) => !tool.writes || context.key.writeUserId !== null).map(
		(tool) => ({
			name: tool.name,
			title: tool.title,
			description: tool.description,
			inputSchema: tool.inputSchema,
			annotations: { title: tool.title, ...tool.annotations }
		})
	);
}

function callTool(
	runtime: Runtime,
	event: McpEvent,
	context: ApiRequestContext,
	request: JsonRpcRequest,
	headers: Headers
): Response {
	const { name } = request.params;
	const input = request.params.arguments ?? {};
	const tool = MCP_TOOLS.find((candidate) => candidate.name === name);

	if (typeof name !== 'string' || tool === undefined) {
		return rpcError(
			request.id,
			JSON_RPC_ERRORS.invalidParams,
			`Unknown tool: ${String(name).slice(0, 100)}`,
			200,
			headers
		);
	}

	if (!isRecord(input)) {
		return rpcError(
			request.id,
			JSON_RPC_ERRORS.invalidParams,
			'The arguments of a tool are an object.',
			200,
			headers
		);
	}

	let result: McpToolResult;

	try {
		const data = tool.run(runtime, context, input);

		result = {
			content: [{ type: 'text', text: JSON.stringify(data) }],
			structuredContent: data
		};
	} catch (error) {
		if (!(error instanceof ApiError)) {
			runtime.logger.error(
				{ err: error, requestId: event.locals.requestId, tool: tool.name },
				'An MCP tool failed'
			);
		}

		result = { content: [{ type: 'text', text: failureText(error) }], isError: true };
	}

	return rpcResult(request.id, result, headers);
}

function failureText(error: unknown): string {
	if (error instanceof ApiError) {
		return `${error.code}: ${error.message}`;
	}

	return 'internal_error: The tool could not be completed.';
}

function answer(
	runtime: Runtime,
	event: McpEvent,
	context: ApiRequestContext,
	request: JsonRpcRequest,
	headers: Headers
): Response {
	switch (request.method) {
		case 'initialize':
			return rpcResult(
				request.id,
				{
					protocolVersion: negotiatedVersion(request.params),
					capabilities: { tools: {} },
					serverInfo: { name: MCP_SERVER_NAME, title: MCP_SERVER_TITLE, version },
					instructions: MCP_INSTRUCTIONS
				},
				headers
			);
		case 'ping':
			return rpcResult(request.id, {}, headers);
		case 'tools/list':
			return rpcResult(request.id, { tools: listedTools(context) }, headers);
		case 'tools/call':
			return callTool(runtime, event, context, request, headers);
		default:
			return rpcError(
				request.id,
				JSON_RPC_ERRORS.methodNotFound,
				'Method not found',
				200,
				headers
			);
	}
}

function respond(
	runtime: Runtime,
	event: McpEvent,
	context: ApiRequestContext,
	headers: Headers,
	body: unknown
): Response {
	const declared = event.request.headers.get('mcp-protocol-version');

	if (declared !== null && !SUPPORTED_VERSIONS.includes(declared)) {
		return rpcError(
			null,
			JSON_RPC_ERRORS.invalidRequest,
			'Unsupported protocol version',
			400,
			headers,
			{ supported: SUPPORTED_VERSIONS, requested: declared.slice(0, 40) }
		);
	}

	if (!isRecord(body) || body.jsonrpc !== '2.0') {
		return rpcError(
			null,
			JSON_RPC_ERRORS.invalidRequest,
			'Send one JSON-RPC 2.0 message. Batches are not supported.',
			400,
			headers
		);
	}

	const { id, method } = body;
	const params = body.params ?? {};

	if (typeof method !== 'string' || id === undefined) {
		headers.set('Cache-Control', 'no-store');

		return new Response(null, { status: 202, headers });
	}

	if ((typeof id !== 'string' && typeof id !== 'number') || !isRecord(params)) {
		return rpcError(null, JSON_RPC_ERRORS.invalidRequest, 'Invalid request', 400, headers);
	}

	return answer(runtime, event, context, { id, method, params }, headers);
}

export function mcpEndpoint(runtime: Runtime, event: McpEvent): Promise<Response> | Response {
	const origin = event.request.headers.get('origin');

	if (
		origin !== null &&
		origin !== runtime.env.ORIGIN &&
		isAllowedOrigin(runtime.db, origin) === null
	) {
		return apiErrorResponse(
			new ApiError(403, 'origin_not_allowed', 'This origin may not use the MCP endpoint.')
		);
	}

	return handleApiCall(runtime, event, (context, headers, body) =>
		respond(runtime, event, context, headers, body)
	);
}
