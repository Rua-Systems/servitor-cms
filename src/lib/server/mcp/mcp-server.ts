import type { RequestEvent } from '@sveltejs/kit';
import { version } from '../../../../package.json';
import {
	JSON_RPC_ERRORS,
	MCP_BATCH_PROTOCOL_VERSION,
	MCP_INSTRUCTIONS,
	MCP_LATEST_PROTOCOL_VERSION,
	MCP_MAX_BATCH_SIZE,
	MCP_PROTOCOL_VERSIONS,
	MCP_SERVER_NAME,
	MCP_SERVER_TITLE
} from '../../constants/mcp';
import { ApiError, apiErrorResponse } from '../api/api-errors';
import { consumeRequestBudget, handleApiCall } from '../api/api-handler';
import { apiPrivateJson } from '../api/api-response';
import type { ApiRequestContext } from '../api/api.interfaces';
import { isAllowedOrigin } from '../api/cors';
import type { Runtime } from '../runtime.interfaces';
import { MCP_TOOLS } from './mcp-tools';
import type { JsonRpcId, JsonRpcRequest, McpToolResult } from './mcp.interfaces';

type McpEvent = Pick<RequestEvent, 'request' | 'url' | 'locals'>;

interface RpcReply {
	status: number;
	payload: object;
}

const SUPPORTED_VERSIONS: readonly string[] = MCP_PROTOCOL_VERSIONS;

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function rpcError(
	id: JsonRpcId | null,
	code: number,
	message: string,
	status: number,
	data?: object
): RpcReply {
	return { status, payload: { jsonrpc: '2.0', id, error: { code, message, data } } };
}

function rpcResult(id: JsonRpcId, result: object): RpcReply {
	return { status: 200, payload: { jsonrpc: '2.0', id, result } };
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
	request: JsonRpcRequest
): RpcReply {
	const { name } = request.params;
	const input = request.params.arguments ?? {};
	const tool = MCP_TOOLS.find((candidate) => candidate.name === name);

	if (typeof name !== 'string' || tool === undefined) {
		return rpcError(
			request.id,
			JSON_RPC_ERRORS.invalidParams,
			`Unknown tool: ${String(name).slice(0, 100)}`,
			200
		);
	}

	if (!isRecord(input)) {
		return rpcError(
			request.id,
			JSON_RPC_ERRORS.invalidParams,
			'The arguments of a tool are an object.',
			200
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

	return rpcResult(request.id, result);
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
	request: JsonRpcRequest
): RpcReply {
	switch (request.method) {
		case 'initialize':
			return rpcResult(request.id, {
				protocolVersion: negotiatedVersion(request.params),
				capabilities: { tools: {} },
				serverInfo: { name: MCP_SERVER_NAME, title: MCP_SERVER_TITLE, version },
				instructions: MCP_INSTRUCTIONS
			});
		case 'ping':
			return rpcResult(request.id, {});
		case 'tools/list':
			return rpcResult(request.id, { tools: listedTools(context) });
		case 'tools/call':
			return callTool(runtime, event, context, request);
		default:
			return rpcError(request.id, JSON_RPC_ERRORS.methodNotFound, 'Method not found', 200);
	}
}

function reply(
	runtime: Runtime,
	event: McpEvent,
	context: ApiRequestContext,
	message: unknown,
	batched: boolean
): RpcReply | null {
	if (!isRecord(message) || message.jsonrpc !== '2.0') {
		return rpcError(null, JSON_RPC_ERRORS.invalidRequest, 'Send JSON-RPC 2.0 messages.', 400);
	}

	const { id, method } = message;
	const params = message.params ?? {};

	if (typeof method !== 'string' || id === undefined) {
		return null;
	}

	if ((typeof id !== 'string' && typeof id !== 'number') || !isRecord(params)) {
		return rpcError(null, JSON_RPC_ERRORS.invalidRequest, 'Invalid request', 400);
	}

	if (batched && method === 'initialize') {
		return rpcError(
			id,
			JSON_RPC_ERRORS.invalidRequest,
			'initialize is not sent in a batch.',
			400
		);
	}

	return answer(runtime, event, context, { id, method, params });
}

function send(result: RpcReply | null, headers: Headers): Response {
	if (result === null) {
		headers.set('Cache-Control', 'no-store');

		return new Response(null, { status: 202, headers });
	}

	return apiPrivateJson(result.payload, result.status, headers);
}

function respondToBatch(
	runtime: Runtime,
	event: McpEvent,
	context: ApiRequestContext,
	headers: Headers,
	messages: unknown[],
	declared: string | null
): Response {
	if (declared !== null && declared !== MCP_BATCH_PROTOCOL_VERSION) {
		return send(
			rpcError(
				null,
				JSON_RPC_ERRORS.invalidRequest,
				`Batches belong to revision ${MCP_BATCH_PROTOCOL_VERSION} only. Send one message.`,
				400
			),
			headers
		);
	}

	if (messages.length === 0 || messages.length > MCP_MAX_BATCH_SIZE) {
		return send(
			rpcError(
				null,
				JSON_RPC_ERRORS.invalidRequest,
				`A batch holds 1 to ${MCP_MAX_BATCH_SIZE} messages.`,
				400
			),
			headers
		);
	}

	messages.slice(1).forEach(() => {
		consumeRequestBudget(runtime, context.key, headers);
	});

	const payloads = messages
		.map((message) => reply(runtime, event, context, message, true))
		.filter((result) => result !== null)
		.map((result) => result.payload);

	if (payloads.length === 0) {
		return send(null, headers);
	}

	return apiPrivateJson(payloads, 200, headers);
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
		return send(
			rpcError(null, JSON_RPC_ERRORS.invalidRequest, 'Unsupported protocol version', 400, {
				supported: SUPPORTED_VERSIONS,
				requested: declared.slice(0, 40)
			}),
			headers
		);
	}

	if (Array.isArray(body)) {
		return respondToBatch(runtime, event, context, headers, body, declared);
	}

	return send(reply(runtime, event, context, body, false), headers);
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
