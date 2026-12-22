<script lang="ts">
	import FilePlus from '@lucide/svelte/icons/file-plus';
	import NativeSelect from '#lib/components/native-select.svelte';
	import Pager from '#lib/components/pager.svelte';
	import PostListEntry from '#lib/components/posts/post-list-entry.svelte';
	import PostListToolbar from '#lib/components/posts/post-list-toolbar.svelte';
	import * as Alert from '#lib/components/ui/alert/index.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import { Label } from '#lib/components/ui/label/index.ts';
	import { postErrorMessage } from '#lib/i18n/post-messages.ts';
	import { m } from '#lib/paraglide/messages.js';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const languageOptions = $derived(
		data.languages
			.filter((language) => language.enabled)
			.map((language) => ({
				value: language.code,
				label: `${language.nativeName} (${language.code})`
			}))
	);

	const errorMessage = $derived.by(() => {
		if (!form || !('error' in form)) {
			return null;
		}

		return postErrorMessage(form.error);
	});

	const filtered = $derived(data.filters.search !== '' || data.filters.status !== null);

	function ownerDetail(own: boolean, ownerName: string): string {
		if (own) {
			return '';
		}

		return m.posts_owner({ name: ownerName });
	}
</script>

<svelte:head>
	<title>{m.posts_title()} · {m.app_name()}</title>
</svelte:head>
<section class="grid gap-6">
	<div class="flex flex-wrap items-end justify-between gap-4">
		<div class="grid gap-1">
			<h1 class="text-2xl font-semibold">{m.posts_title()}</h1>
			<p class="text-muted-foreground">{m.posts_description()}</p>
		</div>
		<form method="POST" action="?/create" class="flex flex-wrap items-end gap-2">
			{#if languageOptions.length > 1}
				<div class="grid gap-2">
					<Label for="new-post-language" class="sr-only">{m.posts_new_language()}</Label>
					<NativeSelect
						id="new-post-language"
						name="languageCode"
						options={languageOptions}
						value={data.defaultLanguage ?? ''}
						required
					/>
				</div>
			{:else}
				<input type="hidden" name="languageCode" value={languageOptions[0]?.value ?? ''} />
			{/if}
			<Button type="submit">
				<FilePlus />
				{m.posts_new()}
			</Button>
		</form>
	</div>
	{#if errorMessage !== null}
		<Alert.Root variant="destructive">
			<Alert.Description>{errorMessage}</Alert.Description>
		</Alert.Root>
	{/if}
	<PostListToolbar
		search={data.filters.search}
		status={data.filters.status}
		showAll={data.showAll}
		canListAll={data.canListAll}
		scopeLabel={m.posts_scope()}
		mineLabel={m.posts_scope_mine()}
		allLabel={m.posts_scope_all()}
	/>
	{#if data.posts.items.length === 0 && filtered}
		<p class="text-sm text-muted-foreground">{m.list_no_matches()}</p>
	{:else if data.posts.items.length === 0}
		<p class="text-sm text-muted-foreground">{m.posts_empty()}</p>
	{:else}
		<ul class="grid gap-3" data-testid="post-list">
			{#each data.posts.items as post (post.id)}
				<PostListEntry
					item={post}
					languages={data.languages}
					detail={ownerDetail(post.own, post.ownerName)}
				/>
			{/each}
		</ul>
		<Pager
			page={data.posts.page}
			pageCount={data.posts.pageCount}
			label={m.posts_title()}
			params={data.listParams}
		/>
	{/if}
</section>
