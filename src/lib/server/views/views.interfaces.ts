export interface ViewRequest {
	method: string;
	ip: string | null;
	userAgent: string | null;
	purpose: string | null;
	signedIn: boolean;
}

export interface MostViewedEntry {
	translationId: string;
	postId: string;
	languageCode: string;
	title: string;
	views: number;
}
