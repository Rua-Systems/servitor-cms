<script lang="ts">
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import {
		dateOfKey,
		dayKey,
		groupByDay,
		monthParam,
		monthWeeks
	} from '#lib/components/calendar/calendar-month.ts';
	import TranslationStatusBadge from '#lib/components/posts/translation-status-badge.svelte';
	import { Button } from '#lib/components/ui/button/index.ts';
	import { postTitle, translationStatusLabel } from '#lib/i18n/post-messages.ts';
	import { m } from '#lib/paraglide/messages.js';
	import { getLocale } from '#lib/paraglide/runtime.js';
	import type { CalendarEntry } from '#lib/server/calendar/calendar.interfaces.ts';
	import { cn } from '#lib/utils.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let timeZone = $state('UTC');

	let hydrated = $state(false);

	const prefix = $derived(monthParam(data.month));

	const title = $derived(
		new Intl.DateTimeFormat(getLocale(), {
			month: 'long',
			year: 'numeric',
			timeZone: 'UTC'
		}).format(new Date(Date.UTC(data.month.year, data.month.month - 1, 1)))
	);

	const weekdays = $derived(
		monthWeeks(data.month)[0].map((key) => ({
			key,
			short: weekdayName(key, 'short'),
			long: weekdayName(key, 'long')
		}))
	);

	const today = $derived(dayKey(data.now, timeZone));

	const byDay = $derived(groupByDay(data.entries.map(view), timeZone));

	const weeks = $derived(
		monthWeeks(data.month).map((week) =>
			week.map((key) => ({
				key,
				number: Number(key.slice(8)),
				label: dayLabel(key),
				inMonth: key.startsWith(prefix),
				today: key === today,
				entries: byDay.get(key) ?? []
			}))
		)
	);

	const agenda = $derived(weeks.flat().filter((day) => day.inMonth && day.entries.length > 0));

	const undated = $derived(data.undated.items.map(view));

	const undatedRest = $derived(data.undated.total - data.undated.items.length);

	onMount(() => {
		timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
		hydrated = true;
	});

	function weekdayName(key: string, width: 'short' | 'long'): string {
		return new Intl.DateTimeFormat(getLocale(), { weekday: width, timeZone: 'UTC' }).format(
			dateOfKey(key)
		);
	}

	function dayLabel(key: string): string {
		return new Intl.DateTimeFormat(getLocale(), {
			weekday: 'long',
			day: 'numeric',
			month: 'long',
			timeZone: 'UTC'
		}).format(dateOfKey(key));
	}

	function view(entry: CalendarEntry) {
		const details: string[] = [];
		let time = '';
		let mark = 'bg-muted-foreground';

		if (entry.kind === 'card') {
			details.push(m.posts_tab_card());
		}

		if (entry.kind === 'page') {
			details.push(m.dashboard_kind_page());
		}

		details.push(entry.languageCode);

		if (!entry.own) {
			details.push(m.posts_owner({ name: entry.ownerName }));
		}

		if (entry.hidden) {
			details.push(m.posts_hidden());
		}

		if (entry.at !== null) {
			time = new Intl.DateTimeFormat(getLocale(), {
				hour: '2-digit',
				minute: '2-digit',
				timeZone
			}).format(entry.at);
		}

		if (entry.status === 'published') {
			mark = 'bg-primary';
		}

		if (entry.status === 'scheduled') {
			mark = 'bg-background ring-2 ring-primary ring-inset';
		}

		return {
			id: entry.translationId,
			postId: entry.postId,
			languageCode: entry.languageCode,
			status: entry.status,
			statusLabel: translationStatusLabel(entry.status),
			hidden: entry.hidden,
			at: entry.at,
			title: postTitle(entry.title),
			detail: details.join(' · '),
			time,
			mark
		};
	}
</script>

<svelte:head>
	<title>{m.calendar_title()} · {m.app_name()}</title>
</svelte:head>
<section class="grid gap-6">
	<div class="flex flex-wrap items-end justify-between gap-4">
		<div class="grid gap-1">
			<h1 class="text-2xl font-semibold">{m.calendar_title()}</h1>
			<p class="text-muted-foreground">{m.calendar_description()}</p>
		</div>
		{#if data.canListAll}
			<form method="GET" class="contents">
				<input type="hidden" name="month" value={prefix} />
				<div class="flex gap-2" role="group" aria-label={m.calendar_scope()}>
					<Button
						type="submit"
						variant="outline"
						class={cn(!data.showAll && 'border-primary bg-muted')}
						aria-pressed={!data.showAll}
					>
						{m.calendar_scope_mine()}
					</Button>
					<Button
						type="submit"
						name="scope"
						value="all"
						variant="outline"
						class={cn(data.showAll && 'border-primary bg-muted')}
						aria-pressed={data.showAll}
					>
						{m.calendar_scope_all()}
					</Button>
				</div>
			</form>
		{/if}
	</div>
	<div class="flex flex-wrap items-center justify-between gap-3">
		<h2 class="text-lg font-semibold" aria-live="polite" data-testid="calendar-month">
			{title}
		</h2>
		<form method="GET" aria-label={m.calendar_navigation()} class="flex items-center gap-2">
			{#if data.showAll}
				<input type="hidden" name="scope" value="all" />
			{/if}
			<Button
				type="submit"
				name="month"
				value={data.previous ?? ''}
				variant="outline"
				size="icon"
				aria-label={m.calendar_previous()}
				disabled={data.previous === null}
			>
				<ChevronLeft />
			</Button>
			<Button
				type="submit"
				name="month"
				value={data.current}
				variant="outline"
				disabled={data.current === prefix}
			>
				{m.calendar_today()}
			</Button>
			<Button
				type="submit"
				name="month"
				value={data.next ?? ''}
				variant="outline"
				size="icon"
				aria-label={m.calendar_next()}
				disabled={data.next === null}
			>
				<ChevronRight />
			</Button>
		</form>
	</div>
	<ul class="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
		<li class="flex items-center gap-1.5">
			<span
				class="size-2.5 rounded-full bg-background ring-2 ring-primary ring-inset"
				aria-hidden="true"
			></span>
			{m.post_status_scheduled()}
		</li>
		<li class="flex items-center gap-1.5">
			<span class="size-2.5 rounded-full bg-muted-foreground" aria-hidden="true"></span>
			{m.post_status_pending_review()}
		</li>
		<li class="flex items-center gap-1.5">
			<span class="size-2.5 rounded-full bg-primary" aria-hidden="true"></span>
			{m.post_status_published()}
		</li>
		<li data-testid="calendar-zone">
			{#if hydrated}
				{m.calendar_zone_local({ zone: timeZone })}
			{:else}
				{m.calendar_zone_utc()}
			{/if}
		</li>
	</ul>
	<table
		class="hidden w-full table-fixed border-separate border-spacing-1 md:table"
		data-testid="calendar-grid"
	>
		<caption class="sr-only">{title}</caption>
		<thead>
			<tr>
				{#each weekdays as weekday (weekday.key)}
					<th
						scope="col"
						class="pb-1 text-left text-xs font-medium text-muted-foreground"
					>
						<span aria-hidden="true">{weekday.short}</span>
						<span class="sr-only">{weekday.long}</span>
					</th>
				{/each}
			</tr>
		</thead>
		<tbody>
			{#each weeks as week (week[0].key)}
				<tr>
					{#each week as day (day.key)}
						<td
							class={cn(
								'h-28 rounded-xl border p-2 align-top',
								!day.inMonth && 'bg-muted/40 text-muted-foreground',
								day.today && 'border-primary'
							)}
							data-day={day.key}
						>
							<time datetime={day.key} class="text-xs font-medium">{day.number}</time>
							{#if day.today}
								<span class="text-xs text-primary">
									· {m.calendar_today_label()}
								</span>
							{/if}
							{#if day.entries.length > 0}
								<ul class="mt-1 grid gap-1">
									{#each day.entries as entry (entry.id)}
										<li>
											<a
												href={resolve(
													`panel/posts/${entry.postId}/${entry.languageCode}`
												)}
												class="block rounded-md px-1 py-0.5 text-xs hover:bg-muted"
											>
												<span
													class="flex items-center gap-1.5 text-muted-foreground"
												>
													<span
														class={cn(
															'size-2 shrink-0 rounded-full',
															entry.mark
														)}
														aria-hidden="true"
													></span>
													<span class="tabular-nums">{entry.time}</span>
													<span class="sr-only">{entry.statusLabel}</span>
												</span>
												<span
													class="line-clamp-2 font-medium text-foreground"
												>
													{entry.title}
												</span>
												{#if entry.hidden}
													<span class="text-destructive">
														{m.posts_hidden()}
													</span>
												{/if}
											</a>
										</li>
									{/each}
								</ul>
							{/if}
						</td>
					{/each}
				</tr>
			{/each}
		</tbody>
	</table>
	{#if agenda.length === 0}
		<p class="text-sm text-muted-foreground">{m.calendar_empty()}</p>
	{:else}
		<ol class="grid gap-3 md:hidden" data-testid="calendar-agenda">
			{#each agenda as day (day.key)}
				<li class="grid gap-2 rounded-2xl border bg-card p-4">
					<h3 class="text-sm font-medium">
						<time datetime={day.key}>{day.label}</time>
					</h3>
					<ul class="grid gap-2">
						{#each day.entries as entry (entry.id)}
							<li class="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
								<span class="text-muted-foreground tabular-nums">{entry.time}</span>
								<a
									href={resolve(
										`panel/posts/${entry.postId}/${entry.languageCode}`
									)}
									class="font-medium underline-offset-4 hover:underline"
								>
									{entry.title}
								</a>
								<TranslationStatusBadge status={entry.status} />
								<span class="text-xs text-muted-foreground">{entry.detail}</span>
							</li>
						{/each}
					</ul>
				</li>
			{/each}
		</ol>
	{/if}
	<div class="grid gap-3">
		<div class="grid gap-1">
			<h2 class="text-lg font-semibold">{m.calendar_undated_title()}</h2>
			<p class="text-sm text-muted-foreground">{m.calendar_undated_description()}</p>
		</div>
		{#if undated.length === 0}
			<p class="text-sm text-muted-foreground">{m.calendar_undated_empty()}</p>
		{:else}
			<ul class="grid gap-2" data-testid="calendar-undated">
				{#each undated as entry (entry.id)}
					<li
						class="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-2xl border bg-card px-4 py-3 text-sm"
					>
						<a
							href={resolve(`panel/posts/${entry.postId}/${entry.languageCode}`)}
							class="font-medium underline-offset-4 hover:underline"
						>
							{entry.title}
						</a>
						<TranslationStatusBadge status={entry.status} />
						<span class="text-xs text-muted-foreground">{entry.detail}</span>
					</li>
				{/each}
			</ul>
			{#if undatedRest > 0}
				<p class="text-sm text-muted-foreground">
					{m.calendar_undated_more({ count: String(undatedRest) })}
				</p>
			{/if}
		{/if}
	</div>
</section>
