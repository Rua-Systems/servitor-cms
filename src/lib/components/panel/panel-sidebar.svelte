<script lang="ts">
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import LogOut from '@lucide/svelte/icons/log-out';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import ServitorMark from '#lib/components/brand/servitor-mark.svelte';
	import { Button } from '#lib/components/ui/button/index.ts';
	import type {
		NavigationGroup,
		NavigationItem
	} from '#lib/modules/interfaces/navigation.interfaces.ts';
	import { cn } from '#lib/utils.ts';
	import { m } from '#lib/paraglide/messages.js';
	import { hasActiveLink, isActiveLink, navigationPathOf } from './panel-navigation';
	import type { PanelSidebarProps } from './panel-sidebar.interfaces';

	let { groups, footerLinks, viewerName, viewerRole, onNavigate }: PanelSidebarProps = $props();

	let chosen = $state<Record<string, boolean>>({});

	const currentPath = $derived(navigationPathOf(page.data) ?? page.url.pathname);

	function isCurrent(item: NavigationItem): boolean {
		return isActiveLink(currentPath, item.activePrefix, item.exact);
	}

	function isOpen(group: NavigationGroup): boolean {
		return chosen[group.id] ?? hasActiveLink(currentPath, group.items);
	}

	function rememberChoice(group: NavigationGroup, open: boolean): void {
		if (open !== isOpen(group)) {
			chosen[group.id] = open;
		}
	}
</script>

{#snippet link(item: NavigationItem)}
	<a
		href={item.href}
		aria-current={isCurrent(item) && 'page'}
		onclick={onNavigate}
		class={cn(
			'flex items-center gap-3 rounded-3xl px-3 py-2 text-sm transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground',
			isCurrent(item) && 'bg-sidebar-accent font-medium text-sidebar-accent-foreground'
		)}
	>
		<item.icon class="size-4 shrink-0" aria-hidden="true" />
		<span>{item.label}</span>
	</a>
{/snippet}

<div class="flex h-full flex-col gap-5 bg-sidebar px-3 py-4 text-sidebar-foreground">
	<a
		href={resolve('panel')}
		class="flex items-center gap-2 px-3 text-base font-semibold"
		onclick={onNavigate}
	>
		<ServitorMark class="size-6 shrink-0" />
		{m.app_name()}
	</a>
	<nav aria-label={m.nav_main()} class="flex min-h-0 flex-1 flex-col gap-4">
		<div class="grid flex-1 content-start gap-4 overflow-y-auto">
			{#each groups as group (group.id)}
				{#if group.collapsible}
					<details
						class="group"
						open={isOpen(group)}
						ontoggle={(event) => rememberChoice(group, event.currentTarget.open)}
					>
						<summary
							class="flex cursor-pointer list-none items-center justify-between gap-2 rounded-3xl px-3 py-1.5 text-xs font-medium tracking-wide text-muted-foreground uppercase transition-colors hover:text-sidebar-foreground [&::-webkit-details-marker]:hidden"
						>
							{group.label}
							<ChevronDown
								class="size-4 shrink-0 transition-transform group-open:rotate-180"
								aria-hidden="true"
							/>
						</summary>
						<div class="grid gap-1 pt-1">
							{#each group.items as item (item.href)}
								{@render link(item)}
							{/each}
						</div>
					</details>
				{:else}
					<div class="grid gap-1">
						{#if group.label !== null}
							<p
								class="px-3 py-1.5 text-xs font-medium tracking-wide text-muted-foreground uppercase"
							>
								{group.label}
							</p>
						{/if}
						{#each group.items as item (item.href)}
							{@render link(item)}
						{/each}
					</div>
				{/if}
			{/each}
		</div>
		<div class="grid gap-1 border-t border-sidebar-border pt-4">
			{#each footerLinks as item (item.href)}
				{@render link(item)}
			{/each}
		</div>
	</nav>
	<div class="grid gap-3 px-3">
		<div class="grid gap-0.5">
			<p class="truncate text-sm font-medium">{viewerName}</p>
			<p class="text-xs text-muted-foreground">{viewerRole}</p>
		</div>

		<form method="POST" action={resolve('panel/logout')}>
			<Button type="submit" variant="outline" size="sm" class="w-full">
				<LogOut class="size-4" aria-hidden="true" />
				{m.common_sign_out()}
			</Button>
		</form>
	</div>
</div>
