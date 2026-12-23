import type { Logger } from 'pino';
import type { ServerErrorContext, ServerErrorReport } from './server-error.interfaces';

const FIRST_SERVER_ERROR_STATUS = 500;

export function reportServerError(
	context: ServerErrorContext,
	logger: Logger
): ServerErrorReport | undefined {
	if (context.expected || context.status < FIRST_SERVER_ERROR_STATUS) {
		return undefined;
	}

	const correlationId = context.requestId || crypto.randomUUID();

	logger.error(
		{
			err: context.error,
			correlationId,
			status: context.status,
			method: context.method,
			route: context.routeId
		},
		'Unhandled server error'
	);

	return { correlationId };
}
