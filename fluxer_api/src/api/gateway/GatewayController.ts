// SPDX-License-Identifier: AGPL-3.0-or-later

import {Config} from '@app/api/Config';
import {RateLimitMiddleware} from '@app/api/middleware/RateLimitMiddleware';
import {OpenAPI} from '@app/api/middleware/ResponseTypeMiddleware';
import {RateLimitConfigs} from '@app/api/RateLimitConfig';
import type {HonoApp} from '@app/api/types/HonoEnv';
import {GatewayBotResponse, GatewayResponse} from '@fluxer/schema/src/domains/gateway/GatewaySchemas';

export function GatewayController(app: HonoApp) {
	app.get(
		'/gateway',
		RateLimitMiddleware(RateLimitConfigs.GATEWAY_BOT_INFO),
		OpenAPI({
			operationId: 'get_gateway',
			summary: 'Get gateway URL',
			responseSchema: GatewayResponse,
			statusCode: 200,
			security: [],
			tags: ['Gateway'],
			description:
				'Retrieves the WebSocket URL of the gateway without authentication. Discord client libraries that read the URL from this endpoint before connecting need it.',
		}),
		(ctx) => ctx.json({url: Config.endpoints.gateway}),
	);
	app.get(
		'/gateway/bot',
		RateLimitMiddleware(RateLimitConfigs.GATEWAY_BOT_INFO),
		OpenAPI({
			operationId: 'get_gateway_bot',
			summary: 'Get gateway information',
			responseSchema: GatewayBotResponse,
			statusCode: 200,
			security: [],
			tags: ['Gateway'],
			description:
				'Retrieves gateway connection information and recommended shard count for establishing WebSocket connections.',
		}),
		async (ctx) => {
			const gatewayRequestService = ctx.get('gatewayRequestService');
			return ctx.json(await gatewayRequestService.getBotGatewayInfo(ctx.req.header('Authorization') ?? null));
		},
	);
}
