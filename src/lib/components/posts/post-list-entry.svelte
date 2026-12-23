<script lang="ts">
	import { resolve } from '$app/paths';
	import FormattedDate from '#lib/components/formatted-date.svelte';
	import { languageLabel, postTitle } from '#lib/i18n/post-messages.ts';
	import { m } from '#lib/paraglide/messages.js';
	import type { PostListEntryProps } from './post-list-entry.interfaces';
	import TranslationStatusBadge from './translation-status-badge.svelte';

	let { item, languages, detail = '' }: PostListEntryProps = $props();
</script>

<li class="grid gap-3 rounded-2xl border bg-card p-4">
	<div class="flex flex-wrap items-baseline justify-between gap-2">
		<a
			href={resolve(`panel/posts/${item.id}`)}
			class="text-base font-semibold underline-offset-4 hover:underline"
		>
			{postTitle(item.translations[0]?.title ?? '')}
		</a>
		<span class="text-xs text-muted-foreground">
			<FormattedDate value={item.updatedAt} />
		</span>
	</div>
	{#if detail !== ''}
		<p class="text-xs text-muted-foreground">{detail}</p>
	{/if}
	{#if item.views > 0}
		<p class="text-xs text-muted-foreground" data-testid="post-views">
			{m.posts_views({ count: String(item.views) })}
		</p>
	{/if}
	<ul class="flex flex-wrap gap-2">
		{#each item.translations as translation (translation.id)}
			<li class="flex items-center gap-2 rounded-full border px-2 py-1 text-xs">
				<span class="font-medium">
					{languageLabel(languages, translation.languageCode)}
				</span>
				<TranslationStatusBadge
					status={translation.status}
					pendingChanges={translation.hasPendingChanges}
				/>
			</li>
		{/each}
	</ul>
	{#if item.hiddenByModerator}
		<p class="text-xs text-destructive">{m.posts_hidden()}</p>
	{/if}
</li>
