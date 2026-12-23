<script lang="ts">
	import { resolve } from '$app/paths';
	import ContentHtml from '#lib/components/content/content-html.svelte';
	import { m } from '#lib/paraglide/messages.js';
	import PublicDate from './public-date.svelte';
	import PublicImage from './public-image.svelte';
	import type { PublicPostProps } from './public-post.interfaces';

	let { post }: PublicPostProps = $props();

	const otherLanguages = $derived(
		post.alternates.filter((alternate) => alternate.languageCode !== post.languageCode)
	);
</script>

<article class="grid gap-8">
	<header class="grid gap-4">
		{#if post.category !== null}
			<a
				href={resolve(`blog/${post.languageCode}/category/${post.category.slug}`)}
				lang={post.languageCode}
				class="w-fit text-sm font-medium tracking-wide text-muted-foreground uppercase hover:text-foreground"
			>
				{post.category.name}
			</a>
		{/if}
		<h1
			class="text-3xl font-semibold tracking-tight text-balance sm:text-4xl"
			lang={post.languageCode}
		>
			{post.title}
		</h1>
		{#if post.excerpt !== ''}
			<p class="text-lg text-pretty text-muted-foreground" lang={post.languageCode}>
				{post.excerpt}
			</p>
		{/if}
		{#if !post.isPage}
			<p class="flex flex-wrap gap-x-3 gap-y-1 text-sm text-muted-foreground">
				<span>{m.public_by({ name: post.authorName })}</span>
				{#if post.publishedAt !== null}
					<PublicDate value={post.publishedAt} />
				{/if}
				<span>{m.posts_reading_time({ minutes: String(post.readingTimeMinutes) })}</span>
			</p>
		{/if}
		{#if otherLanguages.length > 0}
			<nav
				aria-label={m.public_available_in()}
				class="flex flex-wrap gap-x-3 gap-y-1 text-sm"
			>
				<span class="text-muted-foreground">{m.public_available_in()}</span>
				<ul class="flex flex-wrap gap-x-3 gap-y-1">
					{#each otherLanguages as alternate (alternate.languageCode)}
						<li>
							<a
								href={resolve(`blog/${alternate.languageCode}/${alternate.slug}`)}
								hreflang={alternate.languageCode}
								lang={alternate.languageCode}
								class="underline underline-offset-4"
							>
								{alternate.nativeName}
							</a>
						</li>
					{/each}
				</ul>
			</nav>
		{/if}
	</header>
	{#if post.cover !== null}
		<PublicImage image={post.cover} loading="eager" />
	{/if}
	{#if post.series !== null}
		<nav
			aria-label={m.public_series_label()}
			class="grid gap-3 rounded-lg border p-4 text-sm"
			data-testid="series-box"
		>
			<p class="flex flex-wrap items-baseline gap-x-3 gap-y-1">
				<span class="font-medium" lang={post.languageCode}>{post.series.name}</span>
				<span class="text-muted-foreground">
					{m.public_series_part({
						position: String(post.series.position),
						total: String(post.series.total)
					})}
				</span>
			</p>
			<ol class="grid list-decimal gap-1 pl-5" lang={post.languageCode}>
				{#each post.series.parts as part (part.slug)}
					<li>
						{#if part.current}
							<span aria-current="page" class="font-medium">{part.title}</span>
						{:else}
							<a
								href={resolve(`blog/${post.languageCode}/${part.slug}`)}
								class="underline underline-offset-4"
							>
								{part.title}
							</a>
						{/if}
					</li>
				{/each}
			</ol>
		</nav>
	{/if}
	<ContentHtml sanitizedHtml={post.contentHtml} lang={post.languageCode} />
	{#if post.tags.length > 0}
		<footer class="grid gap-3 border-t pt-6">
			<h2 class="text-sm font-medium text-muted-foreground">{m.public_tags()}</h2>
			<ul class="flex flex-wrap gap-2" lang={post.languageCode}>
				{#each post.tags as tag (tag.slug)}
					<li>
						<a
							href={resolve(`blog/${post.languageCode}/tag/${tag.slug}`)}
							class="inline-flex rounded-full border px-3 py-1 text-sm hover:bg-muted"
						>
							{tag.name}
						</a>
					</li>
				{/each}
			</ul>
		</footer>
	{/if}
	{#if post.series !== null && (post.series.previous !== null || post.series.next !== null)}
		<nav
			aria-label={post.series.name}
			class="flex flex-wrap justify-between gap-4 border-t pt-6 text-sm"
		>
			{#if post.series.previous !== null}
				<a
					href={resolve(`blog/${post.languageCode}/${post.series.previous.slug}`)}
					rel="prev"
					class="grid gap-1"
				>
					<span class="text-muted-foreground">{m.public_series_previous()}</span>
					<span class="underline underline-offset-4" lang={post.languageCode}>
						{post.series.previous.title}
					</span>
				</a>
			{/if}
			{#if post.series.next !== null}
				<a
					href={resolve(`blog/${post.languageCode}/${post.series.next.slug}`)}
					rel="next"
					class="ml-auto grid gap-1 text-right"
				>
					<span class="text-muted-foreground">{m.public_series_next()}</span>
					<span class="underline underline-offset-4" lang={post.languageCode}>
						{post.series.next.title}
					</span>
				</a>
			{/if}
		</nav>
	{/if}
	{#if post.related.length > 0}
		<aside class="grid gap-4 border-t pt-6" data-testid="related-posts">
			<h2 class="text-sm font-medium text-muted-foreground">{m.public_related()}</h2>
			<ul class="grid gap-4" lang={post.languageCode}>
				{#each post.related as related (related.slug)}
					<li class="grid gap-1">
						<a
							href={resolve(`blog/${post.languageCode}/${related.slug}`)}
							class="font-medium underline-offset-4 hover:underline"
						>
							{related.title}
						</a>
						{#if related.excerpt !== ''}
							<p class="text-sm text-pretty text-muted-foreground">
								{related.excerpt}
							</p>
						{/if}
					</li>
				{/each}
			</ul>
		</aside>
	{/if}
</article>
