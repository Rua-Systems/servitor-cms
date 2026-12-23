import { generateHTML, generateJSON } from '@tiptap/html/server';
import { Marked } from 'marked';
import { CONTENT_EXTENSIONS } from './content-schema';
import { validateContentDocument } from './document-schema';

const markdown = new Marked({ async: false, gfm: true });

export function documentFromHtml(html: string): unknown {
	return generateJSON(html, CONTENT_EXTENSIONS);
}

export function documentFromMarkdown(source: string): unknown {
	return documentFromHtml(markdown.parse(source, { async: false }));
}

export function editableHtml(json: string): string | null {
	let value: unknown;

	try {
		value = JSON.parse(json);
	} catch {
		return null;
	}

	const validation = validateContentDocument(value);

	if (validation.status !== 'valid') {
		return null;
	}

	return generateHTML(validation.document, CONTENT_EXTENSIONS);
}
