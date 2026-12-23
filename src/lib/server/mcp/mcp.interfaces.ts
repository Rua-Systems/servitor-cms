import type { Runtime } from '../runtime.interfaces';
import type { ApiRequestContext } from '../api/api.interfaces';

export type JsonRpcId = string | number;

export interface JsonRpcRequest {
	id: JsonRpcId;
	method: string;
	params: Record<string, unknown>;
}

export interface McpToolAnnotations {
	readOnlyHint: boolean;
	destructiveHint: boolean;
	idempotentHint: boolean;
	openWorldHint: boolean;
}

export interface McpTool {
	name: string;
	title: string;
	description: string;
	writes: boolean;
	inputSchema: Record<string, unknown>;
	annotations: McpToolAnnotations;
	run: (runtime: Runtime, context: ApiRequestContext, input: unknown) => object;
}

export interface McpToolResult {
	content: { type: 'text'; text: string }[];
	structuredContent?: object;
	isError?: boolean;
}
