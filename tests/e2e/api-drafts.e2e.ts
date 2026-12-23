import { expect, test } from '@playwright/test';
import { E2E_FOUNDER } from '../../playwright.env';
import { editorContent } from './posts-support';
import { confirmedAction, newClient } from './support';

interface DraftBody {
	data: {
		id: string;
		translations: { title: string; status: string; version: number; edit_url: string }[];
	};
}

test('a key that writes creates a draft that only the panel shows', async ({
	browser,
	request
}) => {
	const founder = await newClient(browser, true);
	const name = `Writer ${Date.now()}`;
	const title = `Written by a key ${Date.now()}`;
	const slug = title.toLowerCase().replaceAll(' ', '-');

	await confirmedAction(
		founder,
		async () => {
			await founder.goto('/panel/api-keys');
			await founder.getByLabel('Name').fill(name);

			const option = founder.locator('#api-key-write-user option', {
				hasText: E2E_FOUNDER.email
			});

			await founder
				.getByLabel('Writes drafts as')
				.selectOption((await option.getAttribute('value')) ?? '');
			await founder.getByLabel('Password').fill(E2E_FOUNDER.rotatedPassword);
			await founder.getByRole('button', { name: 'Create key' }).click();
		},
		`The key ${name} was created.`
	);

	const key = await founder.getByTestId('copy-field').inputValue();
	const headers = { Authorization: `Bearer ${key}` };

	await expect(
		founder.getByTestId('api-key-list').locator('li', { hasText: name })
	).toContainText('Writes drafts as');

	const created = await request.post('/api/v1/drafts', {
		headers,
		data: {
			language: 'en',
			title,
			content_format: 'markdown',
			content:
				'## From a script\n\nA **draft** nobody has read yet.\n\n<script>alert(1)</script>'
		}
	});

	expect(created.status()).toBe(201);
	expect(created.headers()['cache-control']).toBe('no-store');
	expect(created.headers()['set-cookie']).toBeUndefined();

	const draft = ((await created.json()) as DraftBody).data;
	const translation = draft.translations[0];

	expect(created.headers()['location']).toContain(`/api/v1/drafts/${draft.id}`);
	expect(translation).toMatchObject({ title, status: 'draft' });
	expect((await request.get(`/api/v1/posts/${draft.id}`, { headers })).status()).toBe(404);
	expect((await request.get(`/blog/en/${slug}`)).status()).toBe(404);

	const refused: [string, string][] = [
		['DELETE', `/api/v1/drafts/${draft.id}`],
		['PATCH', `/api/v1/drafts/${draft.id}/en`],
		['POST', `/api/v1/drafts/${draft.id}/en`],
		['PUT', `/api/v1/posts/${draft.id}/en`]
	];

	for (const [method, path] of refused) {
		const response = await request.fetch(path, { method, headers, data: { title: 'No' } });

		expect([method, response.status()]).toEqual([method, 405]);
	}

	const preflight = await request.fetch('/api/v1/drafts', {
		method: 'OPTIONS',
		headers: { Origin: 'https://other.example', 'Access-Control-Request-Method': 'POST' }
	});

	expect(preflight.headers()['access-control-allow-origin']).toBeUndefined();
	expect(preflight.headers()['access-control-allow-methods'] ?? '').not.toContain('POST');

	const stale = await request.put(`/api/v1/drafts/${draft.id}/en`, {
		headers,
		data: { title: 'Too late', version: translation.version - 1 }
	});
	const saved = await request.put(`/api/v1/drafts/${draft.id}/en`, {
		headers,
		data: { excerpt: 'Added later', version: translation.version }
	});

	expect(stale.status()).toBe(409);
	expect(saved.status()).toBe(200);
	expect(((await saved.json()) as DraftBody).data.translations[0]).toMatchObject({
		title,
		status: 'draft'
	});

	const initialized = await request.post('/api/v1/mcp', {
		headers,
		data: {
			jsonrpc: '2.0',
			id: 1,
			method: 'initialize',
			params: {
				protocolVersion: '2025-06-18',
				capabilities: {},
				clientInfo: { name: 'e2e', version: '1' }
			}
		}
	});
	const tools = await request.post('/api/v1/mcp', {
		headers: { ...headers, 'MCP-Protocol-Version': '2025-06-18' },
		data: { jsonrpc: '2.0', id: 2, method: 'tools/list' }
	});
	const listed = await request.post('/api/v1/mcp', {
		headers,
		data: { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'list_drafts' } }
	});
	const outside = await request.post('/api/v1/mcp', {
		headers: { ...headers, Origin: 'https://other.example' },
		data: { jsonrpc: '2.0', id: 4, method: 'ping' }
	});

	expect(initialized.status()).toBe(200);
	expect(initialized.headers()['set-cookie']).toBeUndefined();
	expect(await initialized.json()).toMatchObject({
		result: { protocolVersion: '2025-06-18', serverInfo: { name: 'servitor-cms' } }
	});
	expect(JSON.stringify(await tools.json())).toContain('save_draft');
	expect(JSON.stringify(await listed.json())).toContain(draft.id);
	expect(outside.status()).toBe(403);
	expect((await request.get('/api/v1/mcp', { headers })).status()).toBe(405);
	expect(
		(
			await request.post('/api/v1/mcp', { data: { jsonrpc: '2.0', id: 5, method: 'ping' } })
		).status()
	).toBe(401);

	await founder.goto('/panel/posts');
	await expect(founder.getByRole('link', { name: title })).toBeVisible();
	await founder.goto(new URL(translation.edit_url).pathname);
	await expect(founder.getByPlaceholder('Post title')).toHaveValue(title);
	await expect(editorContent(founder)).toContainText('A draft nobody has read yet.');
	await expect(editorContent(founder).locator('h2')).toHaveText('From a script');
	await expect(editorContent(founder)).not.toContainText('alert(1)');
});
