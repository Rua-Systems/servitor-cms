<script lang="ts">
	import ArrowLeft from '@lucide/svelte/icons/arrow-left';
	import Pencil from '@lucide/svelte/icons/pencil';
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import CopyField from '#lib/components/copy-field.svelte';
	import FormattedDate from '#lib/components/formatted-date.svelte';
	import * as Alert from '#lib/components/ui/alert/index.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import * as Card from '#lib/components/ui/card/index.ts';
	import * as Dialog from '#lib/components/ui/dialog/index.ts';
	import { Input } from '#lib/components/ui/input/index.ts';
	import { Label } from '#lib/components/ui/label/index.ts';
	import { MAX_MEDIA_ALT_TEXT_LENGTH } from '#lib/constants/media.ts';
	import { mediaUrl } from '#lib/content/media-urls.ts';
	import { formatByteSize } from '#lib/i18n/format.ts';
	import { mediaErrorMessage, mediaUsageRoleLabel } from '#lib/i18n/media-messages.ts';
	import { postTitle } from '#lib/i18n/post-messages.ts';
	import { m } from '#lib/paraglide/messages.js';
	import type { PageProps } from './$types';

	type Usage = PageProps['data']['item']['usages'][number];

	let { data, form }: PageProps = $props();

	let deleteOpen = $state(false);

	const item = $derived(data.item);

	const errorMessage = $derived.by(() => {
		if (!form || !('error' in form)) {
			return null;
		}

		return mediaErrorMessage(form.error);
	});

	const altText = $derived.by(() => {
		if (data.defaultLanguage === null) {
			return '';
		}

		return item.altTexts[data.defaultLanguage] ?? '';
	});

	const address = $derived(`${page.url.origin}${mediaUrl(item.id, 'full')}`);

	function usageDetail(usage: Usage): string {
		const parts = usage.roles.map((role) => mediaUsageRoleLabel(role));

		if (usage.kind === 'card' && usage.cardTypeName !== null) {
			parts.unshift(usage.cardTypeName);
		}

		if (usage.kind === 'post') {
			parts.unshift(m.dashboard_kind_post());
		}

		if (usage.kind === 'page') {
			parts.unshift(m.dashboard_kind_page());
		}

		return parts.join(' · ');
	}
</script>

<svelte:head>
	<title>{m.media_detail_title()} · {m.app_name()}</title>
</svelte:head>
<section class="grid gap-6">
	<div class="grid gap-3">
		<a
			href={resolve('panel/media')}
			class="flex w-fit items-center gap-1 text-sm text-muted-foreground underline-offset-4 hover:underline"
		>
			<ArrowLeft class="size-4" />
			{m.media_back()}
		</a>
		<h1 class="text-2xl font-semibold">{m.media_detail_title()}</h1>
	</div>
	{#if data.edited}
		<Alert.Root>
			<Alert.Description>{m.media_edited_notice()}</Alert.Description>
		</Alert.Root>
	{/if}
	{#if form && 'saved' in form}
		<Alert.Root>
			<Alert.Description>{m.media_alt_saved()}</Alert.Description>
		</Alert.Root>
	{/if}
	{#if errorMessage !== null}
		<Alert.Root variant="destructive">
			<Alert.Description>{errorMessage}</Alert.Description>
		</Alert.Root>
	{/if}
	{#if !item.own}
		<Alert.Root>
			<Alert.Description>{m.media_readonly({ name: item.ownerName })}</Alert.Description>
		</Alert.Root>
	{/if}
	<div class="grid items-start gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
		<div class="grid gap-4">
			<img
				src={mediaUrl(item.id, '1600')}
				alt={altText}
				width={item.width}
				height={item.height}
				class="max-h-[70vh] w-full rounded-2xl border bg-muted object-contain"
				data-testid="media-preview"
			/>
			{#if item.own}
				<div class="flex flex-wrap gap-2">
					{#if item.animated}
						<p class="text-sm text-muted-foreground">{m.media_edit_animated()}</p>
					{:else}
						<Button href={resolve(`panel/media/${item.id}/edit`)}>
							<Pencil />
							{m.media_edit_image()}
						</Button>
					{/if}
					<Button
						variant="destructive"
						disabled={item.inUse}
						onclick={() => (deleteOpen = true)}
					>
						{m.media_delete()}
					</Button>
				</div>
				{#if item.inUse}
					<p class="text-xs text-muted-foreground">{m.media_error_in_use()}</p>
				{/if}
			{/if}
		</div>
		<div class="grid gap-4">
			<Card.Root>
				<Card.Content class="grid gap-4">
					<dl class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
						<dt class="text-muted-foreground">{m.media_detail_dimensions()}</dt>
						<dd>{item.width} × {item.height}</dd>
						<dt class="text-muted-foreground">{m.media_detail_size()}</dt>
						<dd>{formatByteSize(item.byteSize)}</dd>
						<dt class="text-muted-foreground">{m.media_detail_uploaded()}</dt>
						<dd><FormattedDate value={item.createdAt} /></dd>
						<dt class="text-muted-foreground">{m.media_detail_owner()}</dt>
						<dd>{item.ownerName}</dd>
					</dl>
					{#if data.source !== null}
						<p class="text-sm">
							{m.media_derived_from()}
							<a
								href={resolve(`panel/media/${data.source.id}`)}
								class="font-medium underline underline-offset-4"
							>
								{m.media_derived_open()}
							</a>
						</p>
					{/if}
					<CopyField
						id="media-address"
						label={m.media_detail_address()}
						value={address}
					/>
				</Card.Content>
			</Card.Root>
			<Card.Root>
				<Card.Header>
					<Card.Title>{m.media_used_title()}</Card.Title>
				</Card.Header>
				<Card.Content>
					{#if item.usages.length > 0}
						<ul class="grid gap-2" data-testid="media-usages">
							{#each item.usages as usage (usage.postId)}
								<li class="grid gap-0.5 rounded-xl border p-3 text-sm">
									<a
										href={resolve(`panel/posts/${usage.postId}`)}
										class="font-medium underline-offset-4 hover:underline"
									>
										{postTitle(usage.title)}
									</a>
									<span class="text-xs text-muted-foreground">
										{usageDetail(usage)}
										{#if !usage.current}
											· {m.media_used_earlier()}
										{/if}
									</span>
								</li>
							{/each}
						</ul>
					{:else if item.inUse}
						<p class="text-sm text-muted-foreground">{m.media_used_hidden()}</p>
					{:else}
						<p class="text-sm text-muted-foreground">{m.media_used_empty()}</p>
					{/if}
				</Card.Content>
			</Card.Root>
			{#if item.own}
				<Card.Root>
					<Card.Header>
						<Card.Title>{m.media_alt_title()}</Card.Title>
						<Card.Description>{m.media_alt_description()}</Card.Description>
					</Card.Header>
					<Card.Content>
						<form method="POST" action="?/altTexts" class="grid gap-4" use:enhance>
							{#each data.languages as language (language.code)}
								<div class="grid gap-2">
									<Label for={`alt-${language.code}`}>
										{language.nativeName}
									</Label>
									<Input
										id={`alt-${language.code}`}
										name={`alt:${language.code}`}
										value={item.altTexts[language.code] ?? ''}
										maxlength={MAX_MEDIA_ALT_TEXT_LENGTH}
										lang={language.code}
									/>
								</div>
							{/each}
							<div>
								<Button type="submit">{m.media_alt_save()}</Button>
							</div>
						</form>
					</Card.Content>
				</Card.Root>
			{/if}
		</div>
	</div>
</section>
<Dialog.Root bind:open={deleteOpen}>
	<Dialog.Content>
		<Dialog.Header>
			<Dialog.Title>{m.media_delete_title()}</Dialog.Title>
			<Dialog.Description>{m.media_delete_description()}</Dialog.Description>
		</Dialog.Header>
		<form method="POST" action="?/delete" use:enhance>
			<Dialog.Footer>
				<Button type="submit" variant="destructive">{m.media_delete_confirm()}</Button>
			</Dialog.Footer>
		</form>
	</Dialog.Content>
</Dialog.Root>
