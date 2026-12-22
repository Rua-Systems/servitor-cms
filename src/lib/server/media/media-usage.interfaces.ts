import type { MediaUsageRole } from '../../constants/media';
import type { PostKind } from '../posts/posts.interfaces';

export interface MediaUsagePost {
	kind: PostKind;
	title: string;
	cardTypeName: string | null;
}

export interface MediaUsage extends MediaUsagePost {
	postId: string;
	roles: MediaUsageRole[];
}

export interface MediaFolder extends MediaUsagePost {
	postId: string;
	count: number;
}

export interface MediaUsageReference {
	mediaId: string;
	postId: string;
	role: MediaUsageRole;
}
