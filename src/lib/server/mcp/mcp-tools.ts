import { z } from 'zod';
import { API_MAX_PAGE, API_MAX_PER_PAGE, API_SEARCH_MAX_LENGTH } from '../../constants/api';
import { MCP_DEFAULT_PER_PAGE, MCP_MAX_PER_PAGE } from '../../constants/mcp';
import { createApiDraft, listApiDrafts, readApiDraft, saveApiDraft } from '../api/api-drafts';
import { ApiError, notFoundError } from '../api/api-errors';
import { consumeWriteBudget, languageInScope, writeContext } from '../api/api-handler';
import { findApiPost, listApiPosts } from '../api/api-posts';
import { parseBody } from '../api/api-query';
import { listApiCategories, listApiLanguages } from '../api/api-resources';
import { DRAFT_CREATE_BODY, DRAFT_LANGUAGE_PARAM, DRAFT_SAVE_BODY } from '../api/api-schemas';
import type { ApiPost, ApiRequestContext } from '../api/api.interfaces';
import type { McpTool, McpToolAnnotations } from './mcp.interfaces';

const READS: McpToolAnnotations = {
	readOnlyHint: true,
	destructiveHint: false,
	idempotentHint: true,
	openWorldHint: false
};

const ADDS: McpToolAnnotations = {
	readOnlyHint: false,
	destructiveHint: false,
	idempotentHint: false,
	openWorldHint: false
};

const CHANGES: McpToolAnnotations = { ...ADDS, destructiveHint: true };

const page = z.int().min(1).max(API_MAX_PAGE).default(1);

const perPage = z.int().min(1).max(MCP_MAX_PER_PAGE).default(MCP_DEFAULT_PER_PAGE);

const NO_INPUT = z.strictObject({});

const SEARCH_POSTS = z.strictObject({
	query: z.string().trim().min(1).max(API_SEARCH_MAX_LENGTH).optional(),
	language: DRAFT_LANGUAGE_PARAM.optional(),
	category: z.uuid().optional(),
	page,
	per_page: perPage
});

const GET_POST = z.strictObject({ id: z.uuid(), language: DRAFT_LANGUAGE_PARAM.optional() });

const LIST_DRAFTS = z.strictObject({ page, per_page: perPage });

const GET_DRAFT = z.strictObject({ id: z.uuid() });

const SAVE_DRAFT = DRAFT_SAVE_BODY.extend({ id: z.uuid(), language: DRAFT_LANGUAGE_PARAM });

function inputSchema(schema: z.ZodType): Record<string, unknown> {
	const { $schema: _dialect, ...rest } = z.toJSONSchema(schema, { io: 'input' });

	void _dialect;

	return rest;
}

function scopedLanguage(context: ApiRequestContext, value: string): string {
	const code = languageInScope(context, value);

	if (code === null) {
		throw new ApiError(
			400,
			'invalid_query',
			`The language "${value}" is not available to this key.`
		);
	}

	return code;
}

function postSummary(post: ApiPost) {
	return {
		id: post.id,
		author: post.author.name,
		category: post.category?.id ?? null,
		published_at: post.published_at,
		updated_at: post.updated_at,
		translations: post.translations.map((translation) => ({
			language: translation.language,
			title: translation.title,
			slug: translation.slug,
			excerpt: translation.excerpt,
			url: translation.url,
			tags: translation.tags.map((tag) => tag.name)
		}))
	};
}

function writer(runtime: Parameters<McpTool['run']>[0], context: ApiRequestContext) {
	const write = writeContext(runtime, context);

	consumeWriteBudget(runtime, write);

	return write;
}

export const MCP_TOOLS: readonly McpTool[] = [
	{
		name: 'list_languages',
		title: 'List languages',
		description: 'Lists the content languages this key can use, with their codes.',
		writes: false,
		inputSchema: inputSchema(NO_INPUT),
		annotations: READS,
		run: (_runtime, context, input) => {
			parseBody(input, NO_INPUT);

			return listApiLanguages(context, 1, API_MAX_PER_PAGE).body;
		}
	},
	{
		name: 'list_categories',
		title: 'List categories',
		description:
			'Lists the categories this key can use, with their IDs and their names per language.',
		writes: false,
		inputSchema: inputSchema(NO_INPUT),
		annotations: READS,
		run: (_runtime, context, input) => {
			parseBody(input, NO_INPUT);

			return listApiCategories(context, 1, API_MAX_PER_PAGE).body;
		}
	},
	{
		name: 'search_posts',
		title: 'Search published posts',
		description:
			'Lists published posts, newest first, without their content. "query" searches the full text, "language" and "category" narrow the list. Use get_post for the content.',
		writes: false,
		inputSchema: inputSchema(SEARCH_POSTS),
		annotations: READS,
		run: (_runtime, context, input) => {
			const query = parseBody(input, SEARCH_POSTS);
			let languages: string[] | null = null;

			if (query.language !== undefined) {
				languages = [scopedLanguage(context, query.language)];
			}

			const { body } = listApiPosts(context, {
				languages,
				fallback: false,
				categoryId: query.category ?? null,
				seriesId: null,
				tagId: null,
				authorId: null,
				search: query.query ?? null,
				publishedFrom: null,
				publishedTo: null,
				sort: 'published_at',
				order: 'desc',
				page: query.page,
				perPage: query.per_page,
				contentFormat: 'html'
			});

			return { data: body.data.map(postSummary), meta: body.meta };
		}
	},
	{
		name: 'get_post',
		title: 'Get a published post',
		description:
			'Returns a published post with the HTML of its translations. "language" keeps one translation.',
		writes: false,
		inputSchema: inputSchema(GET_POST),
		annotations: READS,
		run: (_runtime, context, input) => {
			const query = parseBody(input, GET_POST);
			const result = findApiPost(context, query.id, 'html');

			if (result === null) {
				throw notFoundError();
			}

			if (query.language === undefined) {
				return result.body;
			}

			const language = scopedLanguage(context, query.language);
			const translations = result.body.data.translations.filter(
				(translation) => translation.language === language
			);

			if (translations.length === 0) {
				throw notFoundError();
			}

			return { data: { ...result.body.data, translations } };
		}
	},
	{
		name: 'list_drafts',
		title: 'List my posts and drafts',
		description:
			'Lists the posts of the user this key writes as, the one changed last first, with the status and title of each translation. Includes drafts and published posts.',
		writes: true,
		inputSchema: inputSchema(LIST_DRAFTS),
		annotations: READS,
		run: (runtime, context, input) => {
			const query = parseBody(input, LIST_DRAFTS);

			return listApiDrafts(writeContext(runtime, context), query.page, query.per_page);
		}
	},
	{
		name: 'get_draft',
		title: 'Get a working draft',
		description:
			'Returns the working draft of each translation of a post of this user: title, slug, excerpt, tags, content as HTML, and the version to send back when saving. Readers do not see a working draft.',
		writes: true,
		inputSchema: inputSchema(GET_DRAFT),
		annotations: READS,
		run: (runtime, context, input) => {
			const query = parseBody(input, GET_DRAFT);

			return readApiDraft(runtime, writeContext(runtime, context), query.id, 'html');
		}
	},
	{
		name: 'create_draft',
		title: 'Create a draft',
		description:
			'Creates a post with a first translation as a draft. Needs "language" and "title". "content" is HTML, or Markdown with content_format "markdown". "category" is a category ID. Nothing is published: a person publishes in the panel at the edit_url of the answer.',
		writes: true,
		inputSchema: inputSchema(DRAFT_CREATE_BODY),
		annotations: ADDS,
		run: (runtime, context, input) =>
			createApiDraft(runtime, writer(runtime, context), parseBody(input, DRAFT_CREATE_BODY))
	},
	{
		name: 'save_draft',
		title: 'Save a working draft',
		description:
			'Saves the working draft of one language of a post, or adds that language when the post does not have it. Send "version" from get_draft for a language that exists; a refusal with "conflict" means the draft changed, so read it again. Fields left out keep their value; "content" and "tags" replace the old ones. Nothing is published, and a published post stays as readers see it.',
		writes: true,
		inputSchema: inputSchema(SAVE_DRAFT),
		annotations: CHANGES,
		run: (runtime, context, input) => {
			const { id, language, ...body } = parseBody(input, SAVE_DRAFT);

			return saveApiDraft(runtime, writer(runtime, context), id, language, body);
		}
	}
];
