import type {
	NavigationGroup,
	NavigationItem
} from '#lib/modules/interfaces/navigation.interfaces.ts';

export interface PanelSidebarProps {
	groups: NavigationGroup[];
	footerLinks: NavigationItem[];
	viewerName: string;
	viewerRole: string;
	onNavigate?: () => void;
}
