<script lang="ts">
	import ArrowLeft from '@lucide/svelte/icons/arrow-left';
	import { enhance, type SubmitFunction } from '$app/forms';
	import { resolve } from '$app/paths';
	import ImageEditor from '#lib/components/media/image-editor.svelte';
	import * as Alert from '#lib/components/ui/alert/index.ts';
	import { mediaErrorMessage } from '#lib/i18n/media-messages.ts';
	import { m } from '#lib/paraglide/messages.js';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	let saving = $state(false);

	const detailHref = $derived(resolve(`panel/media/${data.item.id}`));

	const errorMessage = $derived.by(() => {
		if (!form || !('error' in form)) {
			return null;
		}

		return mediaErrorMessage(form.error);
	});

	const handleSave: SubmitFunction = () => {
		saving = true;

		return async ({ update }) => {
			await update({ reset: false });
			saving = false;
		};
	};
</script>

<svelte:head>
	<title>{m.media_edit_image()} · {m.app_name()}</title>
</svelte:head>
<section class="grid gap-6">
	<div class="grid gap-3">
		<a
			href={detailHref}
			class="flex w-fit items-center gap-1 text-sm text-muted-foreground underline-offset-4 hover:underline"
		>
			<ArrowLeft class="size-4" />
			{m.media_detail_title()}
		</a>
		<div class="grid gap-1">
			<h1 class="text-2xl font-semibold">{m.media_edit_image()}</h1>
			<p class="text-muted-foreground">{m.media_editor_description()}</p>
		</div>
	</div>
	{#if errorMessage !== null}
		<Alert.Root variant="destructive">
			<Alert.Description>{errorMessage}</Alert.Description>
		</Alert.Root>
	{/if}
	<form method="POST" use:enhance={handleSave}>
		<ImageEditor
			id={data.item.id}
			width={data.item.width}
			height={data.item.height}
			{saving}
			cancelHref={detailHref}
		/>
	</form>
</section>
