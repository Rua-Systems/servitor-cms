import type { MediaUsageRole } from '../../constants/media';
import type { PostKind } from '../posts/posts.interfaces';

export interface MediaUsagePost {
	kind: PostKind;
	title: string;
	cardTypeName: string | null;
	ownerId: string;
}

export interface MediaUsage {
	postId: string;
	kind: PostKind;
	title: string;
	cardTypeName: string | null;
	roles: MediaUsageRole[];
	current: boolean;
}

export interface MediaFolder {
	postId: string;
	kind: PostKind;
	title: string;
	cardTypeName: string | null;
	count: number;
}

export interface MediaUsageReference {
	mediaId: string;
	postId: string;
	role: MediaUsageRole;
	current: boolean;
}

export interface MediaUsageViewer {
	id: string;
	seesEveryPost: boolean;
}
