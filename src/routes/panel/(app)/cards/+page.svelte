<script lang="ts">
	import Plus from '@lucide/svelte/icons/plus';
	import { resolve } from '$app/paths';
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

	const typeOptions = $derived(
		data.cardTypes.map((cardType) => ({ value: cardType.id, label: cardType.name }))
	);

	const errorMessage = $derived.by(() => {
		if (!form || !('error' in form)) {
			return null;
		}

		return postErrorMessage(form.error);
	});

	const filtered = $derived(data.filters.search !== '' || data.filters.status !== null);

	function cardDetail(typeName: string | null, own: boolean, ownerName: string): string {
		const parts = [typeName ?? ''];

		if (!own) {
			parts.push(m.posts_owner({ name: ownerName }));
		}

		return parts.filter((part) => part !== '').join(' · ');
	}
</script>

<svelte:head>
	<title>{m.cards_title()} · {m.app_name()}</title>
</svelte:head>
<section class="grid gap-6">
	<div class="flex flex-wrap items-end justify-between gap-4">
		<div class="grid gap-1">
			<h1 class="text-2xl font-semibold">{m.cards_title()}</h1>
			<p class="text-muted-foreground">{m.cards_description()}</p>
		</div>
		{#if data.cardTypes.length > 0}
			<form method="POST" action="?/create" class="flex flex-wrap items-end gap-2">
				<div class="grid gap-2">
					<Label for="new-card-type" class="sr-only">{m.cards_new_type()}</Label>
					<NativeSelect
						id="new-card-type"
						name="cardTypeId"
						options={typeOptions}
						required
					/>
				</div>
				{#if languageOptions.length > 1}
					<div class="grid gap-2">
						<Label for="new-card-language" class="sr-only">
							{m.posts_new_language()}
						</Label>
						<NativeSelect
							id="new-card-language"
							name="languageCode"
							options={languageOptions}
							value={data.defaultLanguage ?? ''}
							required
						/>
					</div>
				{:else}
					<input
						type="hidden"
						name="languageCode"
						value={languageOptions[0]?.value ?? ''}
					/>
				{/if}
				<Button type="submit">
					<Plus />
					{m.cards_new()}
				</Button>
			</form>
		{/if}
	</div>
	{#if data.cardTypes.length === 0}
		<Alert.Root>
			<Alert.Description>
				{m.cards_no_types()}
				{#if data.canManageTypes}
					<a href={resolve('panel/card-types')} class="underline underline-offset-4">
						{m.cards_create_type()}
					</a>
				{/if}
			</Alert.Description>
		</Alert.Root>
	{/if}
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
		scopeLabel={m.cards_scope()}
		mineLabel={m.cards_scope_mine()}
		allLabel={m.cards_scope_all()}
	/>
	{#if data.cards.items.length === 0 && filtered}
		<p class="text-sm text-muted-foreground">{m.list_no_matches()}</p>
	{:else if data.cards.items.length === 0}
		<p class="text-sm text-muted-foreground">{m.cards_empty()}</p>
	{:else}
		<ul class="grid gap-3" data-testid="card-list">
			{#each data.cards.items as card (card.id)}
				<PostListEntry
					item={card}
					languages={data.languages}
					detail={cardDetail(card.cardTypeName, card.own, card.ownerName)}
				/>
			{/each}
		</ul>
		<Pager
			page={data.cards.page}
			pageCount={data.cards.pageCount}
			label={m.cards_title()}
			params={data.listParams}
		/>
	{/if}
</section>
