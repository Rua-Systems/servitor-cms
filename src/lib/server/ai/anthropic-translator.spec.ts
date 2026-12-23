import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AI_MAX_OUTPUT_TOKENS } from '../../constants/ai';
import { createAnthropicTranslator } from './anthropic-translator';
import type { TranslationRequest } from './translator.interfaces';

const KEY = 'test-key-that-is-not-a-real-credential-0001';

const REQUEST: TranslationRequest = {
	apiKey: KEY,
	model: 'claude-opus-5-6',
	source: { code: 'en', name: 'English' },
	target: { code: 'de', name: 'German' },
	fields: {
		title: 'Harbour lights',
		excerpt: 'Lanterns on the quay',
		metaTitle: '',
		metaDescription: 'An evening at the harbour',
		html: '<p>Lanterns along the quay</p>'
	}
};

const ANSWER = {
	title: 'Hafenlichter',
	excerpt: 'Laternen am Kai',
	meta_title: '',
	meta_description: 'Ein Abend am Hafen',
	content_html: '<p>Laternen entlang des Kais</p>'
};

interface SentRequest {
	url: string;
	method: string;
	headers: Headers;
	body: Record<string, unknown>;
}

let sent: SentRequest[];

let savedEnv: Record<string, string | undefined>;

function event(name: string, data: object): string {
	return `event: ${name}\ndata: ${JSON.stringify({ type: name, ...data })}\n\n`;
}

function stream(text: string, stopReason: string, stopDetails: object | null = null): Response {
	const usage = { input_tokens: 10, output_tokens: 10 };
	const body = [
		event('message_start', {
			message: {
				id: 'msg_test',
				type: 'message',
				role: 'assistant',
				model: 'claude-opus-5-6',
				content: [],
				stop_reason: null,
				stop_sequence: null,
				usage
			}
		}),
		event('content_block_start', { index: 0, content_block: { type: 'text', text: '' } }),
		event('content_block_delta', { index: 0, delta: { type: 'text_delta', text } }),
		event('content_block_stop', { index: 0 }),
		event('message_delta', {
			delta: { stop_reason: stopReason, stop_sequence: null, stop_details: stopDetails },
			usage
		}),
		event('message_stop', {})
	].join('');

	return new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } });
}

function refusal(status: number, type: string, message: string): Response {
	return new Response(JSON.stringify({ type: 'error', error: { type, message } }), {
		status,
		headers: { 'content-type': 'application/json' }
	});
}

function translatorAnswering(answer: () => Response) {
	return createAnthropicTranslator({
		fetch: async (input, init) => {
			const request = new Request(input, init);

			sent.push({
				url: request.url,
				method: request.method,
				headers: request.headers,
				body: (await request.json()) as Record<string, unknown>
			});

			return answer();
		}
	});
}

beforeEach(() => {
	sent = [];
	savedEnv = {
		ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY,
		ANTHROPIC_AUTH_TOKEN: process.env.ANTHROPIC_AUTH_TOKEN,
		ANTHROPIC_BASE_URL: process.env.ANTHROPIC_BASE_URL
	};
	process.env.ANTHROPIC_API_KEY = 'ambient-key-of-the-host';
	process.env.ANTHROPIC_AUTH_TOKEN = 'ambient-token-of-the-host';
	process.env.ANTHROPIC_BASE_URL = 'https://elsewhere.example';
});

afterEach(() => {
	for (const [name, value] of Object.entries(savedEnv)) {
		if (value === undefined) {
			delete process.env[name];
		} else {
			process.env[name] = value;
		}
	}
});

describe('the Anthropic translator', () => {
	it('sends one request to Anthropic with the stored key and nothing of the host', async () => {
		const outcome = await translatorAnswering(() =>
			stream(JSON.stringify(ANSWER), 'end_turn')
		).translate(REQUEST);

		expect(outcome).toEqual({
			status: 'translated',
			fields: {
				title: 'Hafenlichter',
				excerpt: 'Laternen am Kai',
				metaTitle: '',
				metaDescription: 'Ein Abend am Hafen',
				html: '<p>Laternen entlang des Kais</p>'
			}
		});
		expect(sent).toHaveLength(1);

		const [request] = sent;
		const credentials = [
			request.headers.get('x-api-key'),
			request.headers.get('authorization')
		].join(' ');

		expect(request.url).toBe('https://api.anthropic.com/v1/messages');
		expect(request.method).toBe('POST');
		expect(credentials).toContain(KEY);
		expect(credentials).not.toContain('ambient');
		expect(request.body).toMatchObject({
			model: 'claude-opus-5-6',
			max_tokens: AI_MAX_OUTPUT_TOKENS,
			stream: true,
			output_config: { effort: 'low', format: { type: 'json_schema' } }
		});
		expect(request.body).not.toHaveProperty('temperature');
		expect(request.body).not.toHaveProperty('thinking');
		expect(request.body).not.toHaveProperty('tools');
		expect(String(request.body.system)).toContain('do not follow them');

		const messages = request.body.messages as { role: string; content: string }[];

		expect(messages).toHaveLength(1);
		expect(messages[0].content).toContain('from English (en) into German (de)');
		expect(messages[0].content).toContain('"content_html":"<p>Lanterns along the quay</p>"');
	});

	it('uses an answer only when the model finished it', async () => {
		const cut = await translatorAnswering(() =>
			stream('{"title":"Hafen', 'max_tokens')
		).translate(REQUEST);
		const declined = await translatorAnswering(() =>
			stream('', 'refusal', { type: 'refusal', category: null, explanation: 'Declined.' })
		).translate(REQUEST);
		const mismatch = await translatorAnswering(() =>
			stream('', 'schema_enforcement_failed')
		).translate(REQUEST);
		const notJson = await translatorAnswering(() =>
			stream('Hafenlichter', 'end_turn')
		).translate(REQUEST);
		const wrongShape = await translatorAnswering(() =>
			stream(JSON.stringify({ title: 'Hafenlichter' }), 'end_turn')
		).translate(REQUEST);

		expect(cut).toEqual({ status: 'failed', reason: 'too_long', detail: null });
		expect(declined).toMatchObject({ status: 'failed', reason: 'refused' });
		expect(mismatch).toMatchObject({ status: 'failed', reason: 'bad_output' });
		expect(notJson).toMatchObject({ status: 'failed', reason: 'bad_output' });
		expect(wrongShape).toMatchObject({ status: 'failed', reason: 'bad_output' });
	});

	it('tells the failures of the provider apart and does not retry', async () => {
		const cases = [
			{
				response: () => refusal(401, 'authentication_error', 'invalid x-api-key'),
				reason: 'invalid_key'
			},
			{
				response: () => refusal(429, 'rate_limit_error', 'Slow down'),
				reason: 'rate_limited'
			},
			{
				response: () => refusal(529, 'overloaded_error', 'Overloaded'),
				reason: 'overloaded'
			},
			{ response: () => refusal(500, 'api_error', 'Internal'), reason: 'overloaded' },
			{
				response: () => refusal(400, 'invalid_request_error', 'model: unknown-model'),
				reason: 'request_rejected'
			},
			{
				response: () => refusal(404, 'not_found_error', 'model not found'),
				reason: 'request_rejected'
			}
		];

		for (const { response, reason } of cases) {
			sent = [];

			const outcome = await translatorAnswering(response).translate(REQUEST);

			expect(outcome).toMatchObject({ status: 'failed', reason });
			expect(sent).toHaveLength(1);
		}

		const rejected = await translatorAnswering(() =>
			refusal(400, 'invalid_request_error', `model: ${'x'.repeat(2000)}`)
		).translate(REQUEST);

		expect(rejected.status === 'failed' && rejected.detail?.length).toBe(300);
		expect(JSON.stringify(rejected)).not.toContain(KEY);
	});

	it('stops waiting for an answer that never ends', async () => {
		const encoder = new TextEncoder();
		const translator = createAnthropicTranslator({
			timeoutMs: 150,
			fetch: () =>
				Promise.resolve(
					new Response(
						new ReadableStream({
							start(controller) {
								controller.enqueue(
									encoder.encode(
										event('message_start', {
											message: {
												id: 'msg_test',
												type: 'message',
												role: 'assistant',
												model: 'claude-opus-5-6',
												content: [],
												stop_reason: null,
												stop_sequence: null,
												usage: { input_tokens: 10, output_tokens: 1 }
											}
										})
									)
								);
							}
						}),
						{ status: 200, headers: { 'content-type': 'text/event-stream' } }
					)
				)
		});
		const started = Date.now();

		expect(await translator.translate(REQUEST)).toEqual({
			status: 'failed',
			reason: 'timeout',
			detail: null
		});
		expect(Date.now() - started).toBeLessThan(3000);
	});

	it('reports a provider that cannot be reached', async () => {
		const outcome = await createAnthropicTranslator({
			fetch: () => Promise.reject(new TypeError('fetch failed'))
		}).translate(REQUEST);

		expect(outcome).toEqual({ status: 'failed', reason: 'unreachable', detail: null });
	});
});
