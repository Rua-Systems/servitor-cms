import type { LucideIcon } from '@lucide/svelte';
import type { ResolvedPathname } from '$app/types';

export interface NavigationLink {
	href: ResolvedPathname;
	label: string;
	activePrefix: string;
}

export interface NavigationItem extends NavigationLink {
	icon: LucideIcon;
	exact: boolean;
}

export interface NavigationGroup {
	id: string;
	label: string | null;
	collapsible: boolean;
	items: NavigationItem[];
}

export type NavigationSection = 'posts' | 'cards' | 'pages';

export interface PanelNavigationAccess {
	pages: boolean;
	reviews: boolean;
	users: boolean;
	audit: boolean;
	languages: boolean;
	categories: boolean;
	series: boolean;
	cardTypes: boolean;
	settings: boolean;
	backups: boolean;
	apiKeys: boolean;
	cors: boolean;
	webhooks: boolean;
}
