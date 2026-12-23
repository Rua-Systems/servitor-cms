<script lang="ts">
	import Eye from '@lucide/svelte/icons/eye';
	import EyeOff from '@lucide/svelte/icons/eye-off';
	import History from '@lucide/svelte/icons/history';
	import Languages from '@lucide/svelte/icons/languages';
	import Images from '@lucide/svelte/icons/images';
	import Save from '@lucide/svelte/icons/save';
	import Send from '@lucide/svelte/icons/send';
	import { onMount, tick, untrack } from 'svelte';
	import { deserialize, enhance, type ActionResult, type SubmitFunction } from '$app/forms';
	import { beforeNavigate } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import CardGalleryField from '#lib/components/cards/card-gallery-field.svelte';
	import CardValueInput from '#lib/components/cards/card-value-input.svelte';
	import EdraEditor from '#lib/components/edra/shadcn/edra-editor.svelte';
	import FormattedDate from '#lib/components/formatted-date.svelte';
	import MediaField from '#lib/components/media/media-field.svelte';
	import type { MediaPreview } from '#lib/components/media/media-field.interfaces.ts';
	import NativeSelect from '#lib/components/native-select.svelte';
	import TranslationStatusBadge from '#lib/components/posts/translation-status-badge.svelte';
	import * as Alert from '#lib/components/ui/alert/index.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import * as Card from '#lib/components/ui/card/index.ts';
	import * as Dialog from '#lib/components/ui/dialog/index.ts';
	import { Input } from '#lib/components/ui/input/index.ts';
	import { Label } from '#lib/components/ui/label/index.ts';
	import { Separator } from '#lib/components/ui/separator/index.ts';
	import * as Tabs from '#lib/components/ui/tabs/index.ts';
	import { Textarea } from '#lib/components/ui/textarea/index.ts';
	import {
		META_DESCRIPTION_MAX_LENGTH,
		META_TITLE_MAX_LENGTH,
		POST_EXCERPT_MAX_LENGTH,
		POST_TITLE_MAX_LENGTH,
		SERIES_POSITION_MAX,
		TAG_INPUT_MAX_LENGTH
	} from '#lib/constants/content.ts';
	import { PAGE_MENU_ORDER_MAX } from '#lib/constants/pages.ts';
	import { hasDocumentContent } from '#lib/content/document-content.ts';
	import {
		languageLabel,
		aiErrorMessage,
		postErrorMessage,
		postTitle
	} from '#lib/i18n/post-messages.ts';
	import { m } from '#lib/paraglide/messages.js';
	import { cn } from '#lib/utils.ts';
	import { errorCodeOf, publishOutcomeOf, savedDraftOf, workflowNoticeOf } from './draft-results';
	import { publishIssues, tabHasIssues } from './publish-readiness';
	import type { PublishIssue, SettingsTab } from './publish-readiness.interfaces';
	import { localDateTimeValue, scheduleIso } from './schedule-input';
	import type {
		DraftSaveMode,
		SaveState,
		TranslationEditorProps,
		WorkflowNotice
	} from './translation-editor.interfaces';

	const AUTOSAVE_DELAY_MS = 3000;

	const MAX_SLUG_INPUT_LENGTH = 120;

	const ESCAPE_LAYERS = '[role="dialog"], [role="menu"], [role="listbox"]';

	const POST_TABS: SettingsTab[] = ['details', 'seo', 'settings'];

	const CARD_TABS: SettingsTab[] = ['card', 'details', 'seo', 'settings'];

	let { data, form }: TranslationEditorProps = $props();

	const initial = untrack(() => data);
	const postId = initial.post.id;
	const languageCode = initial.editor.languageCode;
	const initialContent = initial.editor.draft.content;
	const cardFields = initial.card?.type.fields ?? [];
	const sharedCardFields = cardFields.filter((field) => !field.translatable);
	const translatedCardFields = cardFields.filter((field) => field.translatable);

	let title = $state(initial.editor.draft.title);
	let slug = $state(initial.editor.draft.slug);
	let excerpt = $state(initial.editor.draft.excerpt);
	let metaTitle = $state(initial.editor.draft.metaTitle);
	let metaDescription = $state(initial.editor.draft.metaDescription);
	let tags = $state(initial.editor.draft.tags.join(', '));
	let ogMedia: MediaPreview | null = $state(initial.ogMedia);
	let cover: MediaPreview | null = $state(initial.post.cover);
	let readingTime = $state(initial.editor.draft.readingTimeMinutes);
	let savedAt: Date = $state(initial.editor.draft.updatedAt);
	let saveState: SaveState = $state('saved');
	let saveError: string | null = $state(null);
	let conflict = $state(false);
	let historyNotice = $state(false);
	let deleteOpen = $state(false);
	let publishAt = $state('');
	let editedSinceLoad = $state(false);
	let focusMode = $state(false);
	let hasContent = $state(hasDocumentContent(initialContent));
	let settingsTab: SettingsTab = $state(untrack(() => initialTab()));
	let cardValues: Record<string, string> = $state(
		untrack(() => ({ ...initial.editor.draft.cardValues }))
	);

	let content = initialContent;
	let version = initial.editor.draft.version;
	let changeCounter = 0;
	let savedCounter = 0;
	let timer: ReturnType<typeof setTimeout> | undefined;
	let queue: Promise<void> = Promise.resolve();

	const translations = $derived(data.translations);
	const addableLanguages = $derived(
		data.languages
			.filter((language) => language.enabled)
			.filter(
				(language) => !translations.some((entry) => entry.languageCode === language.code)
			)
			.map((language) => ({
				value: language.code,
				label: `${language.nativeName} (${language.code})`
			}))
	);
	const categoryOptions = $derived([
		{ value: '', label: m.posts_no_category() },
		...data.categories.map((category) => ({
			value: category.id,
			label: categoryName(category.translations)
		}))
	]);
	const seriesOptions = $derived([
		{ value: '', label: m.posts_no_series() },
		...data.series.map((entry) => ({
			value: entry.id,
			label: categoryName(entry.translations)
		}))
	]);
	const inSeries = $derived(data.card === null && !data.post.isPage);
	const cardForm = $derived(form !== null && form !== undefined && 'cardForm' in form);
	const aiError = $derived(aiErrorMessage(errorCodeOf(form)));
	const aiDetail = $derived.by(() => {
		if (
			form !== null &&
			form !== undefined &&
			'aiDetail' in form &&
			typeof form.aiDetail === 'string'
		) {
			return m.posts_ai_error_detail({ detail: form.aiDetail });
		}

		return null;
	});
	let translating = $state(false);
	const formError = $derived.by(() => {
		if (cardForm || aiError !== null) {
			return null;
		}

		return postErrorMessage(errorCodeOf(form));
	});
	const cardError = $derived.by(() => {
		if (!cardForm) {
			return null;
		}

		return cardErrorMessage(errorCodeOf(form));
	});
	const settingsSaved = $derived(form !== null && form !== undefined && 'settingsSaved' in form);
	const cardSettingsSaved = $derived(
		form !== null && form !== undefined && 'cardSettingsSaved' in form
	);
	const settingsTabs = $derived.by(() => {
		if (data.card !== null) {
			return CARD_TABS;
		}

		return POST_TABS;
	});
	const cardReadiness = $derived.by(() => {
		if (data.card === null) {
			return null;
		}

		return { fields: cardFields, shared: data.card.values, translated: cardValues };
	});
	const labels = $derived.by(() => {
		if (data.post.isPage) {
			return {
				titlePlaceholder: m.pages_field_title_placeholder(),
				settingsDescription: m.pages_settings_description(),
				settingsSaved: m.pages_settings_saved(),
				settingsLocked: m.pages_settings_locked(),
				deleteTitle: m.pages_delete(),
				deleteDescription: m.pages_delete_description(),
				deleteConfirmTitle: m.pages_delete_confirm_title(),
				deleteConfirmDescription: m.pages_delete_confirm_description()
			};
		}

		let settingsLocked = m.posts_settings_locked();

		if (inSeries) {
			settingsLocked = m.posts_settings_locked_series();
		}

		return {
			titlePlaceholder: m.posts_field_title_placeholder(),
			settingsDescription: m.posts_settings_description(),
			settingsSaved: m.posts_settings_saved(),
			settingsLocked,
			deleteTitle: m.posts_delete_title(),
			deleteDescription: m.posts_delete_description(),
			deleteConfirmTitle: m.posts_delete_confirm_title(),
			deleteConfirmDescription: m.posts_delete_confirm_description()
		};
	});
	const restored = $derived(page.url.searchParams.has('restored'));
	const editorPath = resolve(`panel/posts/${postId}/${languageCode}`);
	const workflow = $derived(data.workflow);
	const workflowNotice = $derived(
		workflowMessage(workflowNoticeOf(page.url.searchParams.get('workflow')))
	);
	const issues = $derived(
		publishIssues({
			title,
			hasContent,
			excerpt,
			metaDescription,
			card: cardReadiness,
			page: data.post.isPage
		})
	);
	const canSchedule = $derived(workflow.publishedAt === null);
	const canUnpublish = $derived(
		workflow.status === 'published' || workflow.status === 'scheduled'
	);
	const republishes = $derived(
		workflow.status === 'unpublished' && workflow.unchangedSinceLive && !editedSinceLoad
	);
	const publishLabel = $derived.by(() => {
		if (!republishes && !workflow.trusted) {
			return m.workflow_submit();
		}

		if (canSchedule && publishAt !== '') {
			return m.workflow_schedule();
		}

		if (republishes && !canSchedule) {
			return m.workflow_publish_again();
		}

		return m.workflow_publish();
	});

	onMount(() => {
		if (workflow.scheduledAt !== null && canSchedule) {
			publishAt = localDateTimeValue(workflow.scheduledAt);
		}
	});

	$effect(() => {
		if (!focusMode) {
			return;
		}

		const root = document.documentElement;
		const previousOverflow = root.style.overflow;

		root.style.overflow = 'hidden';

		return () => {
			root.style.overflow = previousOverflow;
		};
	});

	function toggleFocusMode(): void {
		focusMode = !focusMode;
	}

	function leaveFocusMode(event: KeyboardEvent): void {
		if (!focusMode || event.key !== 'Escape') {
			return;
		}

		if (event.target instanceof Element && event.target.closest(ESCAPE_LAYERS) !== null) {
			return;
		}

		focusMode = false;
	}

	function initialTab(): SettingsTab {
		if (initial.card !== null) {
			return 'card';
		}

		return 'details';
	}

	function tabLabel(tab: SettingsTab): string {
		switch (tab) {
			case 'card':
				return m.posts_tab_card();
			case 'seo':
				return m.posts_tab_seo();
			case 'settings':
				return m.posts_tab_settings();
			default:
				return m.posts_tab_details();
		}
	}

	function fieldLabel(issue: PublishIssue): string {
		switch (issue.field) {
			case 'title':
				return m.posts_field_title();
			case 'content':
				return m.editor_content_label();
			case 'excerpt':
				return m.posts_field_excerpt();
			case 'cardField':
				return cardFieldLabel(issue.key);
			default:
				return m.posts_field_meta_description();
		}
	}

	function fieldElement(issue: PublishIssue): HTMLElement | null {
		switch (issue.field) {
			case 'title':
				return document.getElementById('post-title');
			case 'content':
				return document.querySelector<HTMLElement>('.edra-content');
			case 'excerpt':
				return document.getElementById('post-excerpt');
			case 'cardField':
				return document.getElementById(cardFieldId(issue.key));
			default:
				return document.getElementById('post-meta-description');
		}
	}

	function cardFieldId(key: string): string {
		return `card-field-${key}`;
	}

	function cardFieldLabel(key: string): string {
		return cardFields.find((field) => field.key === key)?.label ?? key;
	}

	function cardErrorMessage(code: string | undefined): string | null {
		if (
			code === 'invalid_card_value' &&
			form !== null &&
			form !== undefined &&
			'cardField' in form
		) {
			return m.cards_error_invalid_value({ label: cardFieldLabel(String(form.cardField)) });
		}

		if (code === 'too_many_images') {
			return m.cards_error_too_many_images();
		}

		if (code === 'locked') {
			return m.cards_settings_locked();
		}

		return postErrorMessage(code);
	}

	function translatedCardChanged(key: string, value: string): void {
		cardValues[key] = value;
		changed();
	}

	async function showIssue(issue: PublishIssue): Promise<void> {
		if (issue.tab !== null) {
			settingsTab = issue.tab;
		}

		await tick();
		fieldElement(issue)?.focus();
	}

	function workflowMessage(notice: WorkflowNotice | null): string | null {
		switch (notice) {
			case 'published':
				return m.workflow_outcome_published();
			case 'scheduled':
				return m.workflow_outcome_scheduled();
			case 'submitted':
				return m.workflow_outcome_submitted();
			case 'republished':
				return m.workflow_outcome_republished();
			case 'unpublished':
				return m.workflow_unpublished();
			default:
				return null;
		}
	}

	function categoryName(entries: { languageCode: string; name: string }[]): string {
		const own = entries.find((entry) => entry.languageCode === languageCode);

		if (own !== undefined) {
			return own.name;
		}

		const fallback = entries.find((entry) => entry.languageCode === data.defaultLanguage);

		return fallback?.name ?? entries[0]?.name ?? '';
	}

	function hasUnsavedChanges(): boolean {
		return changeCounter !== savedCounter;
	}

	function changed(): void {
		editedSinceLoad = true;
		changeCounter += 1;
		saveState = 'dirty';
		historyNotice = false;
		schedule();
	}

	function contentChanged(next: string): void {
		content = next;
		hasContent = hasDocumentContent(next);
		changed();
	}

	function schedule(): void {
		clearTimeout(timer);
		timer = setTimeout(() => {
			persist('autosave');
		}, AUTOSAVE_DELAY_MS);
	}

	function flush(): void {
		if (hasUnsavedChanges()) {
			persist('autosave');
		}
	}

	function persist(mode: DraftSaveMode): Promise<void> {
		clearTimeout(timer);
		queue = queue.then(() => run(mode));

		return queue;
	}

	async function run(mode: DraftSaveMode): Promise<void> {
		if (conflict) {
			return;
		}

		if (mode === 'autosave' && !hasUnsavedChanges()) {
			return;
		}

		saveState = 'saving';
		await send(mode, changeCounter, slug);
	}

	function draftBody(): FormData {
		const body = new FormData();

		body.set('title', title);
		body.set('slug', slug);
		body.set('excerpt', excerpt);
		body.set('metaTitle', metaTitle);
		body.set('metaDescription', metaDescription);
		body.set('ogMediaId', ogMedia?.id ?? '');
		body.set('tags', tags);
		body.set('content', content);
		body.set('version', String(version));

		for (const [key, value] of Object.entries(cardValues)) {
			body.set(`card:${key}`, value);
		}

		return body;
	}

	async function postAction(action: string, body: FormData): Promise<ActionResult | null> {
		try {
			const response = await fetch(`?/${action}`, {
				method: 'POST',
				body,
				headers: { 'x-sveltekit-action': 'true' }
			});

			return deserialize(await response.text());
		} catch {
			return null;
		}
	}

	async function send(mode: DraftSaveMode, sentCounter: number, sentSlug: string): Promise<void> {
		const result = await postAction(mode, draftBody());

		if (result === null) {
			saveState = 'error';
			saveError = m.posts_error_network();

			return;
		}

		handleResult(result, sentCounter, sentSlug);
	}

	function publish(): void {
		clearTimeout(timer);
		queue = queue.then(() => runPublish());
	}

	async function runPublish(): Promise<void> {
		if (conflict) {
			return;
		}

		const sentCounter = changeCounter;
		const sentSlug = slug;
		const body = draftBody();

		body.set('scheduledAt', requestedSchedule());
		saveState = 'saving';

		const result = await postAction('publish', body);

		if (result === null) {
			saveState = 'error';
			saveError = m.posts_error_network();

			return;
		}

		const outcome = publishOutcomeOf(result.type === 'success' && result.data);

		if (outcome !== null) {
			savedCounter = sentCounter;
			window.location.assign(`${editorPath}?workflow=${outcome}`);

			return;
		}

		handleResult(result, sentCounter, sentSlug);
	}

	function unpublish(): void {
		clearTimeout(timer);
		queue = queue.then(() => runUnpublish());
	}

	async function runUnpublish(): Promise<void> {
		await run('autosave');

		if (conflict || hasUnsavedChanges()) {
			return;
		}

		const result = await postAction('unpublish', new FormData());

		if (result === null) {
			saveState = 'error';
			saveError = m.posts_error_network();

			return;
		}

		if (result.type === 'success') {
			window.location.assign(`${editorPath}?workflow=unpublished`);

			return;
		}

		handleResult(result, changeCounter, slug);
	}

	function requestedSchedule(): string {
		if (!canSchedule) {
			return '';
		}

		return scheduleIso(publishAt);
	}

	function handleResult(result: ActionResult, sentCounter: number, sentSlug: string): void {
		const saved = savedDraftOf(result.type === 'success' && result.data);

		if (saved !== null) {
			version = saved.version;
			savedCounter = sentCounter;
			readingTime = saved.readingTimeMinutes;
			savedAt = new Date(saved.savedAt);
			saveError = null;
			historyNotice = saved.mode === 'save' && saved.snapshot;

			if (slug === sentSlug) {
				slug = saved.slug;
			}

			if (hasUnsavedChanges()) {
				saveState = 'dirty';
				schedule();
			} else {
				saveState = 'saved';
			}

			return;
		}

		if (result.type === 'redirect') {
			window.location.assign(result.location);

			return;
		}

		const code = errorCodeOf(result.type === 'failure' && result.data);

		conflict = code === 'conflict';
		saveState = 'error';
		saveError = postErrorMessage(code) ?? m.posts_error_generic();
	}

	const coverHint = $derived.by(() => {
		if (data.card !== null) {
			return m.cards_cover_hint();
		}

		return undefined;
	});

	const keepCardState: SubmitFunction = () => {
		return async ({ update }) => {
			await update({ reset: false });
		};
	};

	const keepSettingsState: SubmitFunction = () => {
		return async ({ update }) => {
			await update({ reset: false, refreshAll: false });
		};
	};

	beforeNavigate((navigation) => {
		if (navigation.shallow && navigation.type === 'goto') return;

		if (!hasUnsavedChanges() || conflict) {
			return;
		}

		navigation.cancel();

		const target = navigation.to?.url;

		if (navigation.type === 'leave' || target === undefined) {
			return;
		}

		persist('autosave').then(() => {
			if (!hasUnsavedChanges()) {
				window.location.assign(target.href);
			}
		});
	});
</script>

{#snippet saveStatus()}
	{#if saveState === 'saving'}
		{m.posts_saving()}
	{:else if saveState === 'dirty'}
		{m.posts_unsaved_changes()}
	{:else if saveState === 'error'}
		{m.posts_save_failed()}
	{:else}
		{m.posts_saved_at()}
		<FormattedDate value={savedAt} />
	{/if}
{/snippet}
<svelte:window onkeydown={leaveFocusMode} />
<section class="grid gap-6">
	<div class="grid gap-3">
		{#if data.card !== null}
			<a
				href={resolve('panel/cards')}
				class="text-sm text-muted-foreground underline-offset-4 hover:underline"
			>
				{m.cards_back()}
			</a>
		{:else if data.post.isPage}
			<a
				href={resolve('panel/pages')}
				class="text-sm text-muted-foreground underline-offset-4 hover:underline"
			>
				{m.pages_back()}
			</a>
		{:else}
			<a
				href={resolve('panel/posts')}
				class="text-sm text-muted-foreground underline-offset-4 hover:underline"
			>
				{m.posts_back()}
			</a>
		{/if}
		<h1 class="text-2xl font-semibold">{postTitle(title)}</h1>
		<div class="flex flex-wrap items-center gap-3" data-testid="editor-actions">
			<Button
				variant="outline"
				href={resolve(`panel/posts/${postId}/${languageCode}/revisions`)}
			>
				<History />
				{m.revisions_title()}
			</Button>

			<Button variant="outline" href="{resolve('panel/media')}?post={postId}">
				<Images />
				{m.nav_media()}
			</Button>
			<Button variant="outline" href={resolve(`panel/preview/${postId}/${languageCode}`)}>
				<Eye />
				{m.posts_preview()}
			</Button>

			<Button onclick={() => persist('save')} disabled={conflict}>
				<Save />
				{m.posts_save()}
			</Button>
			<span class="text-sm text-muted-foreground" role="status" aria-live="polite">
				{@render saveStatus()}
			</span>
		</div>
		<nav aria-label={m.posts_translations()} class="flex flex-wrap items-center gap-2">
			{#each translations as translation (translation.id)}
				<a
					href={resolve(`panel/posts/${postId}/${translation.languageCode}`)}
					aria-current={translation.languageCode === languageCode}
					class={cn(
						'flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm hover:bg-muted',
						translation.languageCode === languageCode && 'bg-muted font-medium'
					)}
				>
					<span>{languageLabel(data.languages, translation.languageCode)}</span>
					<TranslationStatusBadge
						status={translation.status}
						pendingChanges={translation.hasPendingChanges}
					/>
				</a>
			{/each}
			{#if addableLanguages.length > 0}
				<form
					method="POST"
					action="?/addTranslation"
					class="flex flex-wrap items-center gap-2"
					onsubmit={(event) => {
						translating = event.submitter?.getAttribute('formaction') === '?/translate';
					}}
				>
					<Label for="add-translation-language" class="sr-only">
						{m.posts_add_translation_language()}
					</Label>
					<NativeSelect
						id="add-translation-language"
						name="languageCode"
						options={addableLanguages}
						class="h-8 w-auto"
					/>
					<Button type="submit" size="sm" variant="outline">
						{m.posts_add_translation()}
					</Button>
					{#if data.aiTranslation}
						<Button
							type="submit"
							size="sm"
							variant="outline"
							formaction="?/translate"
							title={m.posts_translate_with_ai_hint()}
							disabled={translating}
							data-testid="translate-with-ai"
						>
							<Languages />
							{m.posts_translate_with_ai()}
						</Button>
					{/if}
				</form>
			{/if}
		</nav>
	</div>
	{#if translating}
		<Alert.Root>
			<Alert.Description>{m.posts_translate_with_ai_hint()}</Alert.Description>
		</Alert.Root>
	{/if}
	{#if aiError !== null}
		<Alert.Root variant="destructive" data-testid="ai-error">
			<Alert.Description>
				{aiError}
				{#if aiDetail !== null}
					<span class="block">{aiDetail}</span>
				{/if}
			</Alert.Description>
		</Alert.Root>
	{/if}
	{#if conflict}
		<Alert.Root variant="destructive">
			<Alert.Description>
				{m.posts_error_conflict()}
				<a
					href={resolve(`panel/posts/${postId}/${languageCode}`)}
					data-sveltekit-reload
					class="underline"
				>
					{m.posts_reload()}
				</a>
			</Alert.Description>
		</Alert.Root>
	{:else if saveError !== null}
		<Alert.Root variant="destructive">
			<Alert.Description>{saveError}</Alert.Description>
		</Alert.Root>
	{/if}
	{#if historyNotice}
		<Alert.Root>
			<Alert.Description>{m.posts_saved_to_history()}</Alert.Description>
		</Alert.Root>
	{/if}
	{#if restored}
		<Alert.Root>
			<Alert.Description>{m.revisions_restored()}</Alert.Description>
		</Alert.Root>
	{/if}
	{#if workflowNotice !== null}
		<Alert.Root>
			<Alert.Description>{workflowNotice}</Alert.Description>
		</Alert.Root>
	{/if}
	{#if workflow.rejection !== null}
		<Alert.Root variant="destructive">
			<Alert.Description>
				{m.workflow_rejected({ note: workflow.rejection.note })}
			</Alert.Description>
		</Alert.Root>
	{/if}
	{#if data.post.hiddenByModerator}
		<Alert.Root variant="destructive">
			<Alert.Description>
				{m.posts_hidden_reason({ reason: data.post.hiddenReason ?? '' })}
			</Alert.Description>
		</Alert.Root>
	{/if}
	<div class="grid gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
		<div
			class={cn(
				'grid content-start',
				focusMode && 'fixed inset-0 z-40 overflow-y-auto bg-background px-4 py-6 sm:px-8'
			)}
			lang={languageCode}
			data-testid="writing-area"
		>
			<div class={cn('grid content-start gap-4', focusMode && 'mx-auto w-full max-w-3xl')}>
				{#if focusMode}
					<div
						class="flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground"
					>
						<span>{@render saveStatus()}</span>
						<span>{m.editor_focus_mode_hint()}</span>
					</div>
				{/if}
				<Label for="post-title" class="sr-only">{m.posts_field_title()}</Label>
				<Input
					id="post-title"
					bind:value={title}
					maxlength={POST_TITLE_MAX_LENGTH}
					placeholder={labels.titlePlaceholder}
					class="h-auto rounded-2xl py-3 text-2xl font-semibold"
					oninput={changed}
					onblur={flush}
				/>
				<EdraEditor
					content={initialContent}
					{languageCode}
					onChange={contentChanged}
					onBlur={flush}
					{focusMode}
					onToggleFocus={toggleFocusMode}
				/>
				<p class="text-sm text-muted-foreground">
					{m.posts_reading_time({ minutes: String(readingTime) })}
				</p>
			</div>
		</div>
		<aside
			class="grid content-start gap-4 xl:sticky xl:top-6 xl:max-h-[calc(100svh-3rem)] xl:self-start xl:overflow-y-auto"
		>
			<Card.Root>
				<Card.Header>
					<Card.Title><h2 class="font-semibold">{m.workflow_title()}</h2></Card.Title>
				</Card.Header>
				<Card.Content class="grid gap-4">
					<div class="grid gap-2 text-sm">
						<div>
							<TranslationStatusBadge
								status={workflow.status}
								pendingChanges={workflow.pending}
							/>
						</div>
						{#if workflow.publishedAt !== null}
							<p class="text-muted-foreground">
								{m.workflow_published_at()}
								<FormattedDate value={workflow.publishedAt} />
							</p>
						{/if}
						{#if workflow.status === 'scheduled' && workflow.scheduledAt !== null}
							<p class="text-muted-foreground">
								{m.workflow_scheduled_for()}
								<FormattedDate value={workflow.scheduledAt} />
							</p>
						{/if}
						{#if workflow.pending}
							<p class="text-muted-foreground">{m.workflow_pending_notice()}</p>
						{/if}
					</div>
					{#if canSchedule}
						<div class="grid gap-2">
							<Label for="publish-at">{m.workflow_schedule_label()}</Label>
							<Input id="publish-at" type="datetime-local" bind:value={publishAt} />
							<p class="text-xs text-muted-foreground">
								{m.workflow_schedule_hint()}
							</p>
						</div>
					{/if}
					{#if !workflow.trusted && !republishes}
						<p class="text-xs text-muted-foreground">{m.workflow_untrusted_hint()}</p>
					{/if}
					{#if issues.length > 0}
						<div class="grid gap-1 text-sm" data-testid="publish-missing">
							<p class="text-muted-foreground">{m.posts_publish_missing()}</p>
							<ul class="flex flex-wrap gap-x-3 gap-y-1">
								{#each issues as issue (`${issue.field}:${issue.key}`)}
									<li>
										<button
											type="button"
											class="text-destructive underline-offset-4 hover:underline"
											onclick={() => showIssue(issue)}
										>
											{fieldLabel(issue)}
										</button>
									</li>
								{/each}
							</ul>
						</div>
					{/if}
					<div class="flex flex-wrap gap-2">
						<Button onclick={publish} disabled={conflict || issues.length > 0}>
							<Send />
							{publishLabel}
						</Button>
						{#if canUnpublish}
							<Button variant="outline" onclick={unpublish} disabled={conflict}>
								<EyeOff />
								{m.workflow_unpublish()}
							</Button>
						{/if}
					</div>
					<Separator />
					<Tabs.Root bind:value={settingsTab}>
						<Tabs.List class="w-full">
							{#each settingsTabs as tab (tab)}
								<Tabs.Trigger value={tab}>
									{tabLabel(tab)}
									{#if tabHasIssues(issues, tab)}
										<span
											class="size-1.5 rounded-full bg-destructive"
											aria-hidden="true"
										></span>
										<span class="sr-only">{m.posts_tab_incomplete()}</span>
									{/if}
								</Tabs.Trigger>
							{/each}
						</Tabs.List>
						{#if data.card !== null}
							<Tabs.Content value="card" class="grid gap-4 pt-2">
								<p class="text-muted-foreground">
									{m.cards_type({ name: data.card.type.name })}
								</p>
								{#if translatedCardFields.length > 0}
									<div class="grid gap-4" lang={languageCode}>
										<h3 class="text-sm font-semibold">
											{m.cards_fields_translated()}
										</h3>
										{#each translatedCardFields as field (field.key)}
											<CardValueInput
												{field}
												id={cardFieldId(field.key)}
												value={cardValues[field.key] ?? ''}
												onInput={(value) =>
													translatedCardChanged(field.key, value)}
												onBlur={flush}
											/>
										{/each}
									</div>
								{/if}
								<form
									method="POST"
									action="?/cardSettings"
									class="grid gap-4"
									use:enhance={keepCardState}
								>
									<h3 class="text-sm font-semibold">{m.cards_fields_shared()}</h3>
									{#each sharedCardFields as field (field.key)}
										<CardValueInput
											{field}
											id={cardFieldId(field.key)}
											name={`card:${field.key}`}
											value={data.card.values[field.key] ?? ''}
											disabled={data.post.settingsLocked}
										/>
									{/each}
									<CardGalleryField
										items={data.card.gallery}
										{languageCode}
										name="gallery"
										disabled={data.post.settingsLocked}
									/>
									{#if data.post.settingsLocked}
										<p class="text-xs text-muted-foreground">
											{m.cards_settings_locked()}
										</p>
									{/if}
									{#if cardSettingsSaved}
										<p class="text-sm text-muted-foreground" role="status">
											{m.cards_settings_saved()}
										</p>
									{/if}
									{#if cardError !== null}
										<p class="text-sm text-destructive" role="alert">
											{cardError}
										</p>
									{/if}
									<div>
										<Button
											type="submit"
											variant="outline"
											disabled={data.post.settingsLocked}
										>
											{m.cards_settings_save()}
										</Button>
									</div>
								</form>
							</Tabs.Content>
						{/if}
						<Tabs.Content value="details" class="grid gap-4 pt-2">
							<div class="grid gap-2">
								<Label for="post-slug">{m.posts_field_slug()}</Label>
								<Input
									id="post-slug"
									bind:value={slug}
									maxlength={MAX_SLUG_INPUT_LENGTH}
									placeholder={m.posts_field_slug_placeholder()}
									oninput={changed}
									onblur={flush}
								/>
								<p class="text-xs text-muted-foreground">
									{m.posts_field_slug_hint()}
								</p>
								{#if data.editor.liveSlug !== null}
									<p class="text-xs text-muted-foreground">
										{m.posts_live_slug({ slug: data.editor.liveSlug })}
									</p>
								{/if}
							</div>
							<div class="grid gap-2">
								<Label for="post-excerpt">{m.posts_field_excerpt()}</Label>
								<Textarea
									id="post-excerpt"
									bind:value={excerpt}
									maxlength={POST_EXCERPT_MAX_LENGTH}
									rows={3}
									oninput={changed}
									onblur={flush}
								/>
							</div>
							{#if !data.post.isPage}
								<div class="grid gap-2">
									<Label for="post-tags">{m.posts_field_tags()}</Label>
									<Input
										id="post-tags"
										bind:value={tags}
										maxlength={TAG_INPUT_MAX_LENGTH}
										placeholder={m.posts_field_tags_placeholder()}
										oninput={changed}
										onblur={flush}
									/>
									<p class="text-xs text-muted-foreground">
										{m.posts_field_tags_hint()}
									</p>
								</div>
							{/if}
						</Tabs.Content>
						<Tabs.Content value="seo" class="grid gap-4 pt-2">
							<div class="grid gap-2">
								<Label for="post-meta-title">{m.posts_field_meta_title()}</Label>
								<Input
									id="post-meta-title"
									bind:value={metaTitle}
									maxlength={META_TITLE_MAX_LENGTH}
									oninput={changed}
									onblur={flush}
								/>
							</div>
							<div class="grid gap-2">
								<Label for="post-meta-description">
									{m.posts_field_meta_description()}
								</Label>
								<Textarea
									id="post-meta-description"
									bind:value={metaDescription}
									maxlength={META_DESCRIPTION_MAX_LENGTH}
									rows={3}
									oninput={changed}
									onblur={flush}
								/>
							</div>
							<MediaField
								id="post-og-image"
								label={m.posts_field_og_image()}
								description={m.posts_field_og_image_hint()}
								bind:value={ogMedia}
								{languageCode}
								onChange={changed}
							/>
						</Tabs.Content>
						<Tabs.Content value="settings" class="grid gap-4 pt-2">
							<p class="text-muted-foreground">{labels.settingsDescription}</p>
							<form
								method="POST"
								action="?/settings"
								class="grid gap-4"
								use:enhance={keepSettingsState}
							>
								{#if data.post.isPage}
									<div class="grid gap-2">
										<Label for="page-menu-order">
											{m.pages_field_menu_order()}
										</Label>
										<Input
											id="page-menu-order"
											name="menuOrder"
											type="number"
											min={0}
											max={PAGE_MENU_ORDER_MAX}
											step={1}
											inputmode="numeric"
											value={data.post.menuOrder ?? ''}
											disabled={data.post.settingsLocked}
										/>
										<p class="text-xs text-muted-foreground">
											{m.pages_field_menu_order_hint()}
										</p>
									</div>
								{:else}
									<div class="grid gap-2">
										<Label for="post-category">
											{m.posts_field_category()}
										</Label>
										<NativeSelect
											id="post-category"
											name="categoryId"
											options={categoryOptions}
											value={data.post.categoryId ?? ''}
										/>
									</div>
								{/if}
								{#if inSeries && data.series.length > 0}
									<div class="grid gap-2">
										<Label for="post-series">{m.posts_field_series()}</Label>
										<NativeSelect
											id="post-series"
											name="seriesId"
											options={seriesOptions}
											value={data.post.seriesId ?? ''}
										/>
									</div>
									<div class="grid gap-2">
										<Label for="post-series-position">
											{m.posts_field_series_position()}
										</Label>
										<Input
											id="post-series-position"
											name="seriesPosition"
											type="number"
											min={1}
											max={SERIES_POSITION_MAX}
											step={1}
											inputmode="numeric"
											value={data.post.seriesPosition ?? ''}
										/>
										<p class="text-xs text-muted-foreground">
											{m.posts_field_series_position_hint()}
										</p>
									</div>
								{/if}
								<MediaField
									id="post-cover"
									label={m.posts_field_cover()}
									description={coverHint}
									bind:value={cover}
									{languageCode}
									name="coverMediaId"
									disabled={data.post.settingsLocked}
								/>
								{#if data.post.settingsLocked}
									<p class="text-xs text-muted-foreground">
										{labels.settingsLocked}
									</p>
								{/if}
								{#if settingsSaved}
									<p class="text-sm text-muted-foreground" role="status">
										{labels.settingsSaved}
									</p>
								{/if}
								{#if formError !== null}
									<p class="text-sm text-destructive" role="alert">{formError}</p>
								{/if}
								<div>
									<Button
										type="submit"
										variant="outline"
										disabled={data.post.settingsLocked}
									>
										{m.posts_settings_save()}
									</Button>
								</div>
							</form>
						</Tabs.Content>
					</Tabs.Root>
				</Card.Content>
			</Card.Root>
			<Card.Root>
				<Card.Header>
					<Card.Title><h2 class="font-semibold">{labels.deleteTitle}</h2></Card.Title>
					<Card.Description>{labels.deleteDescription}</Card.Description>
				</Card.Header>
				<Card.Content>
					<Button variant="destructive" onclick={() => (deleteOpen = true)}>
						{labels.deleteTitle}
					</Button>
				</Card.Content>
			</Card.Root>
		</aside>
	</div>
</section>
<Dialog.Root bind:open={deleteOpen}>
	<Dialog.Content>
		<Dialog.Header>
			<Dialog.Title>{labels.deleteConfirmTitle}</Dialog.Title>
			<Dialog.Description>{labels.deleteConfirmDescription}</Dialog.Description>
		</Dialog.Header>
		<form method="POST" action="?/delete">
			<Dialog.Footer>
				<Button type="button" variant="outline" onclick={() => (deleteOpen = false)}>
					{m.common_cancel()}
				</Button>

				<Button type="submit" variant="destructive">{m.posts_delete_confirm()}</Button>
			</Dialog.Footer>
		</form>
	</Dialog.Content>
</Dialog.Root>
