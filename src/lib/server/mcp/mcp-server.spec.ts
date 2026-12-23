import { count, eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { API_WRITE_RATE_LIMIT_PER_MINUTE } from '../../constants/api';
import { MCP_MAX_BATCH_SIZE, MCP_PROTOCOL_VERSIONS } from '../../constants/mcp';
import type { AuthUser } from '../auth/auth';
import { contentLanguages, corsOrigins, posts, user } from '../db/schema';
import { ensureDefaultContentLanguage } from '../languages/languages';
import { createLogger } from '../logging/logger';
import { apiWriteRequest, insertTestApiKey } from '../testing/api';
import { TestCookieJar } from '../testing/cookie-jar';
import { createTestPost, paragraphs, publishTestDraft } from '../testing/posts';
import { createTestRuntime, TEST_ORIGIN } from '../testing/runtime';
import { mcpEndpoint } from './mcp-server';

const PASSWORD = 'Kx7-quiet-harbor-19';

interface RpcBody {
	id: number | string | null;
	result?: Record<string, unknown>;
	error?: { code: number; message: string; data?: Record<string, unknown> };
}

interface ToolAnswer {
	isError: boolean;
	text: string;
	data: Record<string, unknown> | undefined;
}

let harness: ReturnType<typeof createTestRuntime>;

let ada: AuthUser;

let wren: AuthUser;

let keys: Record<'read' | 'ada' | 'adaEnglish' | 'wren', string>;

function send(
	key: string | null,
	body: unknown,
	headers: Record<string, string> = {}
): Promise<Response> | Response {
	return mcpEndpoint(harness.runtime, apiWriteRequest('/mcp', key, 'POST', body, headers));
}

async function rpc(
	key: string | null,
	method: string,
	params: Record<string, unknown> = {},
	headers: Record<string, string> = {}
): Promise<RpcBody> {
	const response = await send(key, { jsonrpc: '2.0', id: 7, method, params }, headers);

	expect(response.status).toBe(200);
	expect(response.headers.get('content-type')).toContain('application/json');
	expect(response.headers.get('cache-control')).toBe('no-store');

	return (await response.json()) as RpcBody;
}

async function tool(
	key: string,
	name: string,
	input: Record<string, unknown> = {}
): Promise<ToolAnswer> {
	const body = await rpc(key, 'tools/call', { name, arguments: input });
	const result = body.result as {
		content: { type: string; text: string }[];
		structuredContent?: Record<string, unknown>;
		isError?: boolean;
	};

	expect(body.error).toBeUndefined();
	expect(result.content[0].type).toBe('text');

	return {
		isError: result.isError === true,
		text: result.content[0].text,
		data: result.structuredContent
	};
}

function postCount(): number {
	return harness.runtime.db.select({ total: count() }).from(posts).get()?.total ?? 0;
}

function draftOf(answer: ToolAnswer) {
	return answer.data?.data as {
		id: string;
		translations: { language: string; status: string; title: string; version: number }[];
	};
}

beforeEach(async () => {
	harness = createTestRuntime();

	const { db } = harness.runtime;

	ensureDefaultContentLanguage(db, harness.runtime.env, createLogger('silent'));
	db.insert(contentLanguages)
		.values([{ code: 'de', name: 'German', nativeName: 'Deutsch', sortOrder: 1 }])
		.run();
	await harness.createUser({ email: 'founder@example.com', password: PASSWORD, role: 'founder' });
	await harness.createUser({ email: 'ada@example.com', password: PASSWORD, name: 'Ada' });
	await harness.createUser({ email: 'wren@example.com', password: PASSWORD, name: 'Wren' });
	db.update(user)
		.set({ canPublishDirectly: true })
		.where(eq(user.email, 'wren@example.com'))
		.run();

	const founder = (await harness.signIn('founder@example.com', PASSWORD)).actor;

	ada = (await harness.signIn('ada@example.com', PASSWORD)).actor;
	wren = (await harness.signIn('wren@example.com', PASSWORD)).actor;
	keys = {
		read: insertTestApiKey(db, founder.id).key,
		ada: insertTestApiKey(db, founder.id, { writeUserId: ada.id }).key,
		adaEnglish: insertTestApiKey(db, founder.id, { writeUserId: ada.id, languages: ['en'] })
			.key,
		wren: insertTestApiKey(db, founder.id, { writeUserId: wren.id }).key
	};

	const published = createTestPost(harness.runtime, wren);

	expect(
		publishTestDraft(harness.runtime, harness.request(new TestCookieJar()), wren, published, {
			title: 'Harbour lights',
			content: paragraphs('Lanterns along the quay')
		})
	).toMatchObject({ status: 'done' });
});

afterEach(() => {
	harness.dispose();
});

describe('the connection', () => {
	it('needs an API key', async () => {
		const response = await send(null, { jsonrpc: '2.0', id: 1, method: 'ping' });

		expect(response.status).toBe(401);
		expect(response.headers.get('www-authenticate')).toContain('Bearer');
	});

	it('refuses a browser on a site that is not allowed', async () => {
		const message = { jsonrpc: '2.0', id: 1, method: 'ping' };
		const refused = await send(keys.read, message, { origin: 'https://other.example' });

		expect(refused.status).toBe(403);
		expect(await refused.json()).toMatchObject({ error: { code: 'origin_not_allowed' } });
		expect((await send(keys.read, message, { origin: TEST_ORIGIN })).status).toBe(200);

		harness.runtime.db
			.insert(corsOrigins)
			.values({ origin: 'https://app.example', createdBy: ada.id })
			.run();
		expect((await send(keys.read, message, { origin: 'https://app.example' })).status).toBe(
			200
		);
	});

	it('agrees on a protocol version it knows', async () => {
		for (const version of MCP_PROTOCOL_VERSIONS) {
			const body = await rpc(keys.read, 'initialize', {
				protocolVersion: version,
				capabilities: {},
				clientInfo: { name: 'test', version: '1' }
			});

			expect(body).toMatchObject({
				id: 7,
				result: {
					protocolVersion: version,
					capabilities: { tools: {} },
					serverInfo: { name: 'servitor-cms' }
				}
			});
			expect(String(body.result?.instructions)).toContain('Nothing is published');
		}

		const newer = await rpc(keys.read, 'initialize', { protocolVersion: '2026-07-28' });

		expect(newer.result?.protocolVersion).toBe(MCP_PROTOCOL_VERSIONS[0]);
	});

	it('refuses a version header it does not know', async () => {
		const unknown = await send(
			keys.read,
			{ jsonrpc: '2.0', id: 1, method: 'ping' },
			{ 'mcp-protocol-version': '2026-07-28' }
		);
		expect(unknown.status).toBe(400);
		expect(((await unknown.json()) as RpcBody).error?.data).toMatchObject({
			supported: [...MCP_PROTOCOL_VERSIONS],
			requested: '2026-07-28'
		});
		expect(
			(
				await send(
					keys.read,
					{ jsonrpc: '2.0', id: 1, method: 'ping' },
					{ 'mcp-protocol-version': MCP_PROTOCOL_VERSIONS[1] }
				)
			).status
		).toBe(200);
	});

	it('answers a batch of the oldest revision with an array, and no other', async () => {
		const batch = await send(keys.read, [
			{ jsonrpc: '2.0', id: 1, method: 'ping' },
			{ jsonrpc: '2.0', method: 'notifications/initialized' },
			{ jsonrpc: '2.0', id: 2, method: 'tools/list' },
			{ jsonrpc: '2.0', id: 3, method: 'initialize', params: {} },
			'nonsense'
		]);
		const answers = (await batch.json()) as RpcBody[];
		const notifications = await send(
			keys.read,
			[{ jsonrpc: '2.0', method: 'notifications/initialized' }],
			{ 'mcp-protocol-version': '2025-03-26' }
		);
		const newer = await send(keys.read, [{ jsonrpc: '2.0', id: 1, method: 'ping' }], {
			'mcp-protocol-version': MCP_PROTOCOL_VERSIONS[0]
		});
		const tooMany = await send(
			keys.read,
			Array.from({ length: MCP_MAX_BATCH_SIZE + 1 }, (_, id) => ({
				jsonrpc: '2.0',
				id,
				method: 'ping'
			}))
		);

		expect(batch.status).toBe(200);
		expect(answers.map((entry) => entry.id)).toEqual([1, 2, 3, null]);
		expect(answers[0].result).toEqual({});
		expect(answers[1].result?.tools).toHaveLength(4);
		expect(answers[2].error?.code).toBe(-32600);
		expect(answers[3].error?.code).toBe(-32600);
		expect(notifications.status).toBe(202);
		expect(newer.status).toBe(400);
		expect(tooMany.status).toBe(400);
		expect((await send(keys.read, [])).status).toBe(400);
	});

	it('counts every message of a batch against the limit of the key', async () => {
		const limited = insertTestApiKey(harness.runtime.db, ada.id, { rateLimitPerMinute: 3 });
		const first = await send(limited.key, [
			{ jsonrpc: '2.0', id: 1, method: 'ping' },
			{ jsonrpc: '2.0', id: 2, method: 'ping' },
			{ jsonrpc: '2.0', id: 3, method: 'ping' }
		]);
		const second = await send(limited.key, { jsonrpc: '2.0', id: 4, method: 'ping' });

		expect(first.status).toBe(200);
		expect(second.status).toBe(429);
	});

	it('accepts notifications without an answer and answers ping', async () => {
		const notification = await send(keys.read, {
			jsonrpc: '2.0',
			method: 'notifications/initialized'
		});

		expect(notification.status).toBe(202);
		expect(await notification.text()).toBe('');
		expect(await rpc(keys.read, 'ping')).toEqual({ jsonrpc: '2.0', id: 7, result: {} });
		expect((await rpc(keys.read, 'resources/list')).error?.code).toBe(-32601);
	});

	it('takes the body only as JSON', async () => {
		const response = await send(
			keys.read,
			{ jsonrpc: '2.0', id: 1, method: 'ping' },
			{ 'content-type': 'text/plain' }
		);

		expect(response.status).toBe(415);
	});
});

describe('the tools', () => {
	it('lists the write tools only to a key that writes', async () => {
		const read = (await rpc(keys.read, 'tools/list')).result?.tools as { name: string }[];
		const write = (await rpc(keys.ada, 'tools/list')).result?.tools as {
			name: string;
			inputSchema: Record<string, unknown>;
			annotations: Record<string, unknown>;
		}[];

		expect(read.map((entry) => entry.name)).toEqual([
			'list_languages',
			'list_categories',
			'search_posts',
			'get_post'
		]);
		expect(write.map((entry) => entry.name)).toEqual([
			'list_languages',
			'list_categories',
			'search_posts',
			'get_post',
			'list_drafts',
			'get_draft',
			'create_draft',
			'save_draft'
		]);

		for (const entry of write) {
			expect(entry.inputSchema.type, entry.name).toBe('object');
			expect(entry.inputSchema.additionalProperties, entry.name).toBe(false);
			expect(entry.inputSchema, entry.name).not.toHaveProperty('$schema');
		}

		expect(write.find((entry) => entry.name === 'create_draft')?.inputSchema.required).toEqual(
			expect.arrayContaining(['language', 'title'])
		);
		expect(write.find((entry) => entry.name === 'save_draft')?.inputSchema.required).toEqual(
			expect.arrayContaining(['id', 'language'])
		);
		expect(write.find((entry) => entry.name === 'search_posts')?.annotations).toMatchObject({
			readOnlyHint: true
		});
		expect(write.find((entry) => entry.name === 'save_draft')?.annotations).toMatchObject({
			readOnlyHint: false,
			destructiveHint: true
		});
		expect(JSON.stringify(write)).not.toMatch(/publish_|delete_|upload/);
	});

	it('answers an unknown tool with a protocol error', async () => {
		const body = await rpc(keys.ada, 'tools/call', { name: 'publish_post', arguments: {} });

		expect(body.error).toMatchObject({ code: -32602 });
		expect(
			(await rpc(keys.ada, 'tools/call', { name: 'get_post', arguments: [] })).error
		).toMatchObject({ code: -32602 });
	});

	it('reads published posts without their content, and one post with it', async () => {
		const draft = draftOf(
			await tool(keys.wren, 'create_draft', { language: 'en', title: 'Secret plan' })
		);
		const found = await tool(keys.read, 'search_posts', {});
		const searched = await tool(keys.read, 'search_posts', {
			query: 'lanterns',
			language: 'en'
		});
		const listed = found.data?.data as {
			id: string;
			translations: Record<string, unknown>[];
		}[];
		const post = await tool(keys.read, 'get_post', { id: listed[0].id, language: 'en' });

		expect(found.isError).toBe(false);
		expect(listed).toHaveLength(1);
		expect(listed[0].translations[0]).toMatchObject({
			title: 'Harbour lights',
			language: 'en'
		});
		expect(found.text).not.toContain('Lanterns along the quay');
		expect(found.text).not.toContain('Secret plan');
		expect((searched.data?.data as unknown[]).length).toBe(1);
		expect(post.text).toContain('Lanterns along the quay');
		expect(await tool(keys.read, 'get_post', { id: draft.id })).toMatchObject({
			isError: true,
			text: expect.stringContaining('not_found')
		});
		expect(
			await tool(keys.read, 'get_post', { id: listed[0].id, language: 'de' })
		).toMatchObject({ isError: true });
		expect(await tool(keys.read, 'search_posts', { sort: 'views' })).toMatchObject({
			isError: true,
			text: expect.stringContaining('invalid_body')
		});
	});

	it('refuses every write tool to a key that only reads', async () => {
		const before = postCount();
		const calls: [string, Record<string, unknown>][] = [
			['create_draft', { language: 'en', title: 'No' }],
			[
				'save_draft',
				{ id: '3f2504e0-4f89-41d3-9a0c-0305e82c3301', language: 'en', title: 'No' }
			],
			['get_draft', { id: '3f2504e0-4f89-41d3-9a0c-0305e82c3301' }],
			['list_drafts', {}]
		];

		for (const [name, input] of calls) {
			expect(await tool(keys.read, name, input), name).toMatchObject({
				isError: true,
				text: expect.stringContaining('read_only_key')
			});
		}

		expect(postCount()).toBe(before);
	});

	it('creates and saves a draft and publishes nothing', async () => {
		const created = await tool(keys.wren, 'create_draft', {
			language: 'en',
			title: 'Tide tables',
			content_format: 'markdown',
			content: '## High water\n\nAt **noon**.'
		});
		const draft = draftOf(created);
		const saved = await tool(keys.wren, 'save_draft', {
			id: draft.id,
			language: 'en',
			excerpt: 'When to sail',
			version: draft.translations[0].version
		});
		const stale = await tool(keys.wren, 'save_draft', {
			id: draft.id,
			language: 'en',
			title: 'Too late',
			version: draft.translations[0].version - 1
		});
		const forced = await tool(keys.wren, 'save_draft', {
			id: draft.id,
			language: 'en',
			status: 'published',
			version: draftOf(saved).translations[0].version
		});
		const listed = await tool(keys.read, 'search_posts', {});

		expect(created.isError).toBe(false);
		expect(draft.translations[0]).toMatchObject({ status: 'draft', title: 'Tide tables' });
		expect(created.text).toContain('<strong>noon</strong>');
		expect(saved.isError).toBe(false);
		expect(draftOf(saved).translations[0]).toMatchObject({
			status: 'draft',
			title: 'Tide tables'
		});
		expect(stale).toMatchObject({ isError: true, text: expect.stringContaining('conflict') });
		expect(forced).toMatchObject({
			isError: true,
			text: expect.stringContaining('invalid_body')
		});
		expect(listed.text).not.toContain('Tide tables');
		expect((await tool(keys.wren, 'get_draft', { id: draft.id })).text).toContain(
			'When to sail'
		);
	});

	it('keeps a key to the drafts of its user and to its languages', async () => {
		const draft = draftOf(
			await tool(keys.wren, 'create_draft', { language: 'en', title: 'Mine' })
		);

		expect(await tool(keys.ada, 'get_draft', { id: draft.id })).toMatchObject({
			isError: true,
			text: expect.stringContaining('not_found')
		});
		expect(
			await tool(keys.ada, 'save_draft', {
				id: draft.id,
				language: 'en',
				title: 'Taken',
				version: 1
			})
		).toMatchObject({ isError: true, text: expect.stringContaining('not_found') });
		expect(
			await tool(keys.adaEnglish, 'create_draft', { language: 'de', title: 'Nein' })
		).toMatchObject({ isError: true, text: expect.stringContaining('unknown_language') });
		expect(((await tool(keys.ada, 'list_drafts', {})).data?.data as unknown[]).length).toBe(0);
	});

	it('counts only write tools against the write limit', async () => {
		for (let index = 0; index < API_WRITE_RATE_LIMIT_PER_MINUTE; index += 1) {
			expect((await tool(keys.ada, 'create_draft', { nonsense: true })).isError).toBe(true);
		}

		const before = postCount();

		expect(
			await tool(keys.ada, 'create_draft', { language: 'en', title: 'Too many' })
		).toMatchObject({
			isError: true,
			text: expect.stringContaining('rate_limited')
		});
		expect(postCount()).toBe(before);
		expect((await tool(keys.ada, 'list_drafts', {})).isError).toBe(false);
		expect((await tool(keys.ada, 'search_posts', {})).isError).toBe(false);
	});
});
