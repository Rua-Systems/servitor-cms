<script lang="ts">
	import ClipboardCheck from '@lucide/svelte/icons/clipboard-check';
	import FilePlus from '@lucide/svelte/icons/file-plus';
	import ImageUp from '@lucide/svelte/icons/image-up';
	import Plus from '@lucide/svelte/icons/plus';
	import { resolve } from '$app/paths';
	import PostListEntry from '#lib/components/posts/post-list-entry.svelte';
	import * as Alert from '#lib/components/ui/alert/index.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import { postTitle } from '#lib/i18n/post-messages.ts';
	import { m } from '#lib/paraglide/messages.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	function kindLabel(item: { kind: string; cardTypeName: string | null }): string {
		if (item.kind === 'page') {
			return m.dashboard_kind_page();
		}

		return item.cardTypeName ?? m.dashboard_kind_post();
	}
</script>

<svelte:head>
	<title>{m.panel_title()} · {m.app_name()}</title>
</svelte:head>
<section class="grid gap-8">
	<div class="grid gap-4">
		<div class="grid gap-1">
			<h1 class="text-2xl font-semibold">{m.panel_welcome({ name: data.viewer.name })}</h1>
			<p class="text-muted-foreground">{m.dashboard_intro()}</p>
		</div>
		<div class="flex flex-wrap gap-3">
			{#if data.canCreate && data.defaultLanguage !== null}
				<form method="POST" action="{resolve('panel/posts')}?/create">
					<input type="hidden" name="languageCode" value={data.defaultLanguage} />
					<Button type="submit">
						<FilePlus />
						{m.posts_new()}
					</Button>
				</form>
			{/if}
			<Button href={resolve('panel/cards')} variant="outline">
				<Plus />
				{m.cards_new()}
			</Button>
			<Button href={resolve('panel/media')} variant="outline">
				<ImageUp />
				{m.media_upload_choose()}
			</Button>
		</div>
		{#if data.canCreate && data.defaultLanguage === null}
			<p class="text-sm text-muted-foreground">{m.dashboard_no_language()}</p>
		{/if}
	</div>
	{#if data.reviewCount !== null && data.reviewCount > 0}
		<Alert.Root>
			<ClipboardCheck aria-hidden="true" />
			<Alert.Title>
				{m.dashboard_reviews_waiting({ count: String(data.reviewCount) })}
			</Alert.Title>
			<Alert.Description>
				<a href={resolve('panel/reviews')} class="underline underline-offset-4">
					{m.dashboard_reviews_open()}
				</a>
			</Alert.Description>
		</Alert.Root>
	{/if}
	<div class="grid gap-4">
		<div class="grid gap-1">
			<h2 class="text-lg font-semibold">{m.dashboard_recent_title()}</h2>
			<p class="text-sm text-muted-foreground">{m.dashboard_recent_description()}</p>
		</div>
		{#if data.recent.length === 0}
			<p class="text-sm text-muted-foreground">{m.dashboard_recent_empty()}</p>
		{:else}
			<ul class="grid gap-3" data-testid="recent-list">
				{#each data.recent as item (item.id)}
					<PostListEntry {item} languages={data.languages} detail={kindLabel(item)} />
				{/each}
			</ul>
		{/if}
		<div class="flex flex-wrap gap-x-6 gap-y-2 text-sm">
			<a href={resolve('panel/posts')} class="underline underline-offset-4">
				{m.dashboard_all_posts({ count: String(data.postCount) })}
			</a>
			<a href={resolve('panel/cards')} class="underline underline-offset-4">
				{m.dashboard_all_cards({ count: String(data.cardCount) })}
			</a>
		</div>
	</div>
	{#if data.mostViewed.length > 0}
		<div class="grid gap-4">
			<div class="grid gap-1">
				<h2 class="text-lg font-semibold">{m.dashboard_most_viewed_title()}</h2>
				<p class="text-sm text-muted-foreground">
					{m.dashboard_most_viewed_description({ days: String(data.viewDays) })}
				</p>
			</div>
			<ol class="grid gap-2" data-testid="most-viewed">
				{#each data.mostViewed as entry (entry.translationId)}
					<li
						class="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 rounded-2xl border bg-card px-4 py-3 text-sm"
					>
						<span class="flex flex-wrap items-baseline gap-x-2">
							<a
								href={resolve(`panel/posts/${entry.postId}/${entry.languageCode}`)}
								class="font-medium underline-offset-4 hover:underline"
							>
								{postTitle(entry.title)}
							</a>
							<span class="text-xs text-muted-foreground">{entry.languageCode}</span>
						</span>
						<span class="text-muted-foreground tabular-nums">
							{m.posts_views({ count: String(entry.views) })}
						</span>
					</li>
				{/each}
			</ol>
		</div>
	{/if}
</section>
