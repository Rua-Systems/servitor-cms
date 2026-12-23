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

	function pageDetail(item: {
		own: boolean;
		ownerName: string;
		menuOrder: number | null;
	}): string {
		const parts: string[] = [];

		if (item.menuOrder !== null) {
			parts.push(m.pages_in_menu({ order: String(item.menuOrder) }));
		}

		if (!item.own) {
			parts.push(m.posts_owner({ name: item.ownerName }));
		}

		return parts.join(' · ');
	}
</script>

<svelte:head>
	<title>{m.pages_title()} · {m.app_name()}</title>
</svelte:head>
<section class="grid gap-6">
	<div class="flex flex-wrap items-end justify-between gap-4">
		<div class="grid gap-1">
			<h1 class="text-2xl font-semibold">{m.pages_title()}</h1>
			<p class="text-muted-foreground">{m.pages_description()}</p>
		</div>
		<form method="POST" action="?/create" class="flex flex-wrap items-end gap-2">
			{#if languageOptions.length > 1}
				<div class="grid gap-2">
					<Label for="new-page-language" class="sr-only">{m.pages_new_language()}</Label>
					<NativeSelect
						id="new-page-language"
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
				{m.pages_new()}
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
		showAll={false}
		canListAll={false}
		scopeLabel={m.posts_scope()}
		mineLabel={m.posts_scope_mine()}
		allLabel={m.posts_scope_all()}
	/>
	{#if data.pages.items.length === 0 && filtered}
		<p class="text-sm text-muted-foreground">{m.list_no_matches()}</p>
	{:else if data.pages.items.length === 0}
		<p class="text-sm text-muted-foreground">{m.pages_empty()}</p>
	{:else}
		<ul class="grid gap-3" data-testid="page-list">
			{#each data.pages.items as item (item.id)}
				<PostListEntry {item} languages={data.languages} detail={pageDetail(item)} />
			{/each}
		</ul>
		<Pager
			page={data.pages.page}
			pageCount={data.pages.pageCount}
			label={m.pages_title()}
			params={data.listParams}
		/>
	{/if}
</section>
