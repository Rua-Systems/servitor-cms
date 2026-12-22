export interface ServerErrorContext {
	error: unknown;
	expected: boolean;
	status: number;
	requestId: string | undefined;
	method: string;
	routeId: string | null;
}

export interface ServerErrorReport {
	correlationId: string;
}
