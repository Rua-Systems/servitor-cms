<script lang="ts">
	import Upload from '@lucide/svelte/icons/upload';
	import { enhance, type SubmitFunction } from '$app/forms';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import Pager from '#lib/components/pager.svelte';
	import * as Alert from '#lib/components/ui/alert/index.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import * as Card from '#lib/components/ui/card/index.ts';
	import { Input } from '#lib/components/ui/input/index.ts';
	import { Label } from '#lib/components/ui/label/index.ts';
	import {
		MEDIA_THUMBNAIL_VARIANT,
		MEDIA_UPLOAD_ACCEPT,
		MEDIA_USAGE_FILTERS
	} from '#lib/constants/media.ts';
	import { mediaUrl } from '#lib/content/media-urls.ts';
	import { formatByteSize } from '#lib/i18n/format.ts';
	import { mediaErrorMessage, mediaUsageFilterLabel } from '#lib/i18n/media-messages.ts';
	import { postTitle } from '#lib/i18n/post-messages.ts';
	import { m } from '#lib/paraglide/messages.js';
	import { cn } from '#lib/utils.ts';
	import type { PageProps } from './$types';

	type LibraryItem = PageProps['data']['library']['items'][number];

	let { data, form }: PageProps = $props();

	let uploading = $state(false);

	const errorMessage = $derived.by(() => {
		if (!form || !('error' in form)) {
			return null;
		}

		return mediaErrorMessage(form.error);
	});

	const filtered = $derived(data.folder !== null || data.filters.usage !== 'any');

	const foldersLabel = $derived.by(() => {
		if (data.filters.usage === 'cards') {
			return m.media_folders_cards();
		}

		if (data.filters.usage === 'pages') {
			return m.media_folders_pages();
		}

		return m.media_folders_posts();
	});

	const emptyMessage = $derived.by(() => {
		if (filtered || data.showAll) {
			return m.media_no_matches();
		}

		return m.media_empty();
	});

	function altLabel(item: LibraryItem): string {
		if (data.defaultLanguage === null) {
			return '';
		}

		return item.altTexts[data.defaultLanguage] ?? '';
	}

	const scopeQuery = $derived.by(() => {
		if (data.showAll) {
			return '&scope=all';
		}

		return '';
	});

	function folderDetail(folder: { kind: string; cardTypeName: string | null }): string {
		if (folder.kind === 'card') {
			return folder.cardTypeName ?? '';
		}

		if (folder.kind === 'page') {
			return m.dashboard_kind_page();
		}

		return m.dashboard_kind_post();
	}

	const handleUpload: SubmitFunction = () => {
		uploading = true;

		return async ({ update }) => {
			await update();
			uploading = false;
		};
	};
</script>

<svelte:head>
	<title>{m.media_title()} · {m.app_name()}</title>
</svelte:head>
<section class="grid gap-6">
	<div class="grid gap-1">
		<h1 class="text-2xl font-semibold">{m.media_title()}</h1>
		<p class="text-muted-foreground">{m.media_description()}</p>
	</div>
	<Card.Root>
		<Card.Content class="grid gap-3">
			<form
				method="POST"
				action="?/upload"
				enctype="multipart/form-data"
				class="flex flex-wrap items-end gap-3"
				use:enhance={handleUpload}
			>
				<div class="grid gap-2">
					<Label for="media-file">{m.media_upload_label()}</Label>
					<Input
						id="media-file"
						name="file"
						type="file"
						accept={MEDIA_UPLOAD_ACCEPT}
						required
					/>
				</div>
				<Button type="submit" disabled={uploading}>
					<Upload />
					{m.media_upload_submit()}
				</Button>
				{#if uploading}
					<span class="text-sm text-muted-foreground" role="status">
						{m.media_uploading()}
					</span>
				{/if}
			</form>
			<p class="text-xs text-muted-foreground">{m.media_upload_hint()}</p>
		</Card.Content>
	</Card.Root>
	{#if form && 'uploaded' in form}
		<Alert.Root>
			<Alert.Description>{m.media_uploaded()}</Alert.Description>
		</Alert.Root>
	{/if}
	{#if page.url.searchParams.get('deleted') === '1'}
		<Alert.Root>
			<Alert.Description>{m.media_deleted()}</Alert.Description>
		</Alert.Root>
	{/if}
	{#if errorMessage !== null}
		<Alert.Root variant="destructive">
			<Alert.Description>{errorMessage}</Alert.Description>
		</Alert.Root>
	{/if}
	<div class="flex flex-wrap items-end gap-x-8 gap-y-3">
		{#if data.canListAll}
			<form method="GET" class="contents">
				{#if data.folder !== null}
					<input type="hidden" name="post" value={data.folder.postId} />
				{:else if data.filters.usage !== 'any'}
					<input type="hidden" name="usage" value={data.filters.usage} />
				{/if}
				<div class="flex gap-2" role="group" aria-label={m.media_scope_label()}>
					<Button
						type="submit"
						variant="outline"
						class={cn(!data.showAll && 'border-primary bg-muted')}
						aria-pressed={!data.showAll}
					>
						{m.media_scope_mine()}
					</Button>
					<Button
						type="submit"
						name="scope"
						value="all"
						variant="outline"
						class={cn(data.showAll && 'border-primary bg-muted')}
						aria-pressed={data.showAll}
					>
						{m.media_scope_all()}
					</Button>
				</div>
			</form>
		{/if}
		<form method="GET" class="contents">
			{#if data.showAll}
				<input type="hidden" name="scope" value="all" />
			{/if}
			<div class="flex flex-wrap gap-2" role="group" aria-label={m.media_usage_label()}>
				{#each MEDIA_USAGE_FILTERS as usage (usage)}
					<Button
						type="submit"
						name="usage"
						value={usage}
						variant="outline"
						class={cn(
							data.folder === null &&
								data.filters.usage === usage &&
								'border-primary bg-muted'
						)}
						aria-pressed={data.folder === null && data.filters.usage === usage}
					>
						{mediaUsageFilterLabel(usage)}
					</Button>
				{/each}
			</div>
		</form>
	</div>
	{#if data.folder !== null}
		<div
			class="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card p-4"
		>
			<h2 class="text-base font-semibold">
				{m.media_folder_title({ title: postTitle(data.folder.title) })}
			</h2>
			<div class="flex flex-wrap gap-2">
				<Button
					size="sm"
					variant="outline"
					href={resolve(`panel/posts/${data.folder.postId}`)}
				>
					{#if data.folder.kind === 'card'}
						{m.media_folder_open_card()}
					{:else if data.folder.kind === 'page'}
						{m.media_folder_open_page()}
					{:else}
						{m.media_folder_open_post()}
					{/if}
				</Button>
				<Button size="sm" variant="ghost" href={resolve('panel/media')}>
					{m.media_folder_clear()}
				</Button>
			</div>
		</div>
	{:else if data.folders.length > 0}
		<nav class="grid gap-2" aria-label={foldersLabel}>
			<h2 class="text-sm font-medium">{foldersLabel}</h2>
			<ul class="flex flex-wrap gap-2" data-testid="media-folders">
				{#each data.folders as folder (folder.postId)}
					<li>
						<a
							href="{resolve('panel/media')}?post={folder.postId}{scopeQuery}"
							class="flex items-center gap-2 rounded-full border bg-card px-3 py-1.5 text-sm hover:bg-muted"
						>
							<span class="font-medium">{postTitle(folder.title)}</span>
							<span class="text-xs text-muted-foreground">
								{folderDetail(folder)} · {folder.count}
							</span>
						</a>
					</li>
				{/each}
			</ul>
			{#if data.foldersCut}
				<p class="text-xs text-muted-foreground">
					{m.media_folders_cut({ count: String(data.folders.length) })}
				</p>
			{/if}
		</nav>
	{/if}
	{#if data.library.items.length === 0}
		<p class="text-sm text-muted-foreground">{emptyMessage}</p>
	{:else}
		<ul class="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4" data-testid="media-grid">
			{#each data.library.items as item (item.id)}
				<li class="overflow-hidden rounded-2xl border bg-card">
					<a
						href={resolve(`panel/media/${item.id}`)}
						class="grid gap-2 p-2 hover:bg-muted/50"
						aria-label={m.media_open_item({
							width: String(item.width),
							height: String(item.height)
						})}
					>
						<img
							src={mediaUrl(item.id, MEDIA_THUMBNAIL_VARIANT)}
							alt={altLabel(item)}
							width={item.width}
							height={item.height}
							loading="lazy"
							class="aspect-square w-full rounded-xl bg-muted object-cover"
						/>
						<span class="grid gap-0.5 px-1 pb-1 text-xs text-muted-foreground">
							<span>
								{item.width} × {item.height} · {formatByteSize(item.byteSize)}
							</span>
							{#if !item.own}
								<span>{m.media_owner({ name: item.ownerName })}</span>
							{/if}
							{#if item.inUse}
								<span>{m.media_in_use()}</span>
							{/if}
						</span>
					</a>
				</li>
			{/each}
		</ul>
		<Pager
			page={data.library.page}
			pageCount={data.library.pageCount}
			label={m.media_title()}
			params={data.listParams}
		/>
	{/if}
</section>
