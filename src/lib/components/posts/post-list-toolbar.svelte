<script lang="ts">
	import Search from '@lucide/svelte/icons/search';
	import NativeSelect from '#lib/components/native-select.svelte';
	import { Button } from '#lib/components/ui/button/index.ts';
	import { Input } from '#lib/components/ui/input/index.ts';
	import { Label } from '#lib/components/ui/label/index.ts';
	import { POST_TITLE_MAX_LENGTH, TRANSLATION_STATUSES } from '#lib/constants/content.ts';
	import { translationStatusLabel } from '#lib/i18n/post-messages.ts';
	import { m } from '#lib/paraglide/messages.js';
	import { cn } from '#lib/utils.ts';
	import type { PostListToolbarProps } from './post-list-toolbar.interfaces';

	let {
		search,
		status,
		showAll,
		canListAll,
		scopeLabel,
		mineLabel,
		allLabel
	}: PostListToolbarProps = $props();

	const statusOptions = $derived([
		{ value: '', label: m.list_status_any() },
		...TRANSLATION_STATUSES.map((value) => ({ value, label: translationStatusLabel(value) }))
	]);

	const filtered = $derived(search !== '' || status !== null);
</script>

<div class="flex flex-wrap items-end gap-3">
	{#if canListAll}
		<form method="GET" class="contents">
			{#if search !== ''}
				<input type="hidden" name="q" value={search} />
			{/if}
			{#if status !== null}
				<input type="hidden" name="status" value={status} />
			{/if}
			<div class="flex gap-2" role="group" aria-label={scopeLabel}>
				<Button
					type="submit"
					variant="outline"
					class={cn(!showAll && 'border-primary bg-muted')}
					aria-pressed={!showAll}
				>
					{mineLabel}
				</Button>
				<Button
					type="submit"
					name="scope"
					value="all"
					variant="outline"
					class={cn(showAll && 'border-primary bg-muted')}
					aria-pressed={showAll}
				>
					{allLabel}
				</Button>
			</div>
		</form>
	{/if}
	<form method="GET" role="search" class="contents">
		{#if showAll}
			<input type="hidden" name="scope" value="all" />
		{/if}
		<div class="grid min-w-48 flex-1 gap-2">
			<Label for="list-search" class="sr-only">{m.list_search()}</Label>
			<Input
				id="list-search"
				type="search"
				name="q"
				value={search}
				maxlength={POST_TITLE_MAX_LENGTH}
				placeholder={m.list_search()}
			/>
		</div>
		<div class="grid min-w-44 gap-2">
			<Label for="list-status" class="sr-only">{m.list_status()}</Label>
			<NativeSelect
				id="list-status"
				name="status"
				options={statusOptions}
				value={status ?? ''}
			/>
		</div>
		<Button type="submit" variant="outline">
			<Search aria-hidden="true" />
			{m.list_filter()}
		</Button>
	</form>
	{#if filtered}
		<form method="GET" class="contents">
			{#if showAll}
				<input type="hidden" name="scope" value="all" />
			{/if}
			<Button type="submit" variant="ghost">{m.list_clear()}</Button>
		</form>
	{/if}
</div>
