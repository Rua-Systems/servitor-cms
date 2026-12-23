import { describe, expect, it } from 'vitest';
import { documentFromHtml, documentFromMarkdown, editableHtml } from './convert-content';
import { renderContentDocument } from './render-content';

const MEDIA_SRC = '/media/3f2504e0-4f89-41d3-9a0c-0305e82c3301/1600.webp';

function text(value: string, marks: unknown[] = []) {
	if (marks.length === 0) {
		return { type: 'text', text: value };
	}

	return { type: 'text', text: value, marks };
}

function paragraph(...content: unknown[]) {
	return { type: 'paragraph', content };
}

function stored(value: unknown): string {
	const result = renderContentDocument(value);

	if (result.status !== 'rendered') {
		throw new Error(`The document was ${result.status}`);
	}

	return result.content.json;
}

const RICH = {
	type: 'doc',
	content: [
		{ type: 'heading', attrs: { level: 2 }, content: [text('A heading')] },
		paragraph(
			text('Plain, '),
			text('bold', [{ type: 'bold' }]),
			text(' and '),
			text('a link', [
				{
					type: 'link',
					attrs: {
						href: 'https://example.com/',
						target: '_blank',
						rel: 'noopener noreferrer nofollow',
						class: null,
						title: null
					}
				}
			]),
			text(' with '),
			{ type: 'inlineMath', attrs: { latex: 'a^2+b^2=c^2' } }
		),
		{
			type: 'bulletList',
			content: [
				{ type: 'listItem', content: [paragraph(text('First'))] },
				{ type: 'listItem', content: [paragraph(text('Second'))] }
			]
		},
		{
			type: 'codeBlock',
			attrs: { language: 'typescript' },
			content: [text('const answer = 42;')]
		},
		{ type: 'blockquote', content: [paragraph(text('Quoted'))] },
		{ type: 'image', attrs: { src: MEDIA_SRC, alt: 'A boat', width: 1600, height: 900 } },
		{ type: 'videoEmbed', attrs: { provider: 'youtube', videoId: 'dQw4w9WgXcQ' } },
		{ type: 'blockMath', attrs: { latex: '\\int_0^1 x\\,dx' } },
		{
			type: 'table',
			content: [
				{
					type: 'tableRow',
					content: [
						{
							type: 'tableHeader',
							attrs: { colspan: 1, rowspan: 1 },
							content: [paragraph(text('Name'))]
						}
					]
				},
				{
					type: 'tableRow',
					content: [
						{
							type: 'tableCell',
							attrs: { colspan: 1, rowspan: 1 },
							content: [paragraph(text('Servitor'))]
						}
					]
				}
			]
		}
	]
};

describe('editableHtml', () => {
	it('gives HTML that turns back into the same document', () => {
		const json = stored(RICH);
		const html = editableHtml(json);

		expect(html).not.toBeNull();
		expect(stored(documentFromHtml(html ?? ''))).toBe(json);
	});

	it('gives nothing for content that is not a document', () => {
		expect(editableHtml('not json')).toBeNull();
		expect(editableHtml('{"type":"doc","content":[{"type":"script"}]}')).toBeNull();
	});
});

describe('documentFromHtml', () => {
	it('keeps what the editor knows and drops the rest', () => {
		const result = renderContentDocument(
			documentFromHtml(
				'<h2>Title</h2><p onclick="alert(1)">Hello <strong>there</strong><script>alert(1)</script></p><iframe src="https://evil.example/"></iframe><style>p{color:red}</style>'
			)
		);

		expect(result.status).toBe('rendered');

		if (result.status === 'rendered') {
			expect(result.content.html).toContain('<h2>Title</h2>');
			expect(result.content.html).toContain('<strong>there</strong>');
			expect(result.content.html).not.toContain('onclick');
			expect(result.content.html).not.toContain('<script');
			expect(result.content.html).not.toContain('iframe');
			expect(result.content.html).not.toContain('evil.example');
		}
	});

	it('refuses a link that runs a script', () => {
		const result = renderContentDocument(
			documentFromHtml('<p><a href="javascript:alert(1)">Click</a></p>')
		);

		if (result.status === 'rendered') {
			expect(result.content.html).not.toContain('javascript:');
		} else {
			expect(result.status).toBe('invalid');
		}
	});

	it('leaves out an image that is not in the media library', () => {
		const result = renderContentDocument(
			documentFromHtml(
				'<p>Before</p><img src="https://example.com/a.png" alt=""><p>After</p>'
			)
		);

		expect(result.status).toBe('rendered');

		if (result.status === 'rendered') {
			expect(result.content.html).not.toContain('example.com');
			expect(result.content.html).not.toContain('<img');
			expect(result.content.text).toContain('Before');
			expect(result.content.text).toContain('After');
		}
	});
});

describe('documentFromMarkdown', () => {
	it('reads headings, emphasis, lists, links and code', () => {
		const result = renderContentDocument(
			documentFromMarkdown(
				'## Sailing\n\nA **bold** claim with a [link](https://example.com/).\n\n- one\n- two\n\n```ts\nconst a = 1;\n```\n\n| A | B |\n| - | - |\n| 1 | 2 |\n'
			)
		);

		expect(result.status).toBe('rendered');

		if (result.status === 'rendered') {
			expect(result.content.html).toContain('<h2>Sailing</h2>');
			expect(result.content.html).toContain('<strong>bold</strong>');
			expect(result.content.html).toContain('href="https://example.com/"');
			expect(result.content.html).toContain('<li>');
			expect(result.content.html).toContain('<table');
			expect(result.content.text).toContain('const a = 1;');
		}
	});

	it('does not let raw HTML in Markdown through as script', () => {
		const result = renderContentDocument(
			documentFromMarkdown('Hello <script>alert(1)</script> <img src=x onerror=alert(1)>')
		);

		if (result.status === 'rendered') {
			expect(result.content.html).not.toContain('<script');
			expect(result.content.html).not.toContain('onerror');
		} else {
			expect(result.status).toBe('invalid');
		}
	});
});
