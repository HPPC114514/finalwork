import { routePartykitRequest } from 'partyserver';
import { registerAdminRoutes } from './handlers/admin';
import { registerAuthRoutes } from './handlers/auth';
import { registerBackupRoutes } from './handlers/backup';
import { registerBookRoutes } from './handlers/books';
import { authenticateChatConnection, registerChatRoutes } from './handlers/chat';
import { registerClassroomRoutes } from './handlers/classrooms';
import { registerConfigRoutes } from './handlers/config';
import { registerCourseRoutes } from './handlers/courses';
import { registerFavoriteRoutes } from './handlers/favorites';
import { registerPreferenceRoutes } from './handlers/preferences';
import { registerProfileRoutes } from './handlers/profiles';
import { registerReservationRoutes } from './handlers/reservations';
import { registerUploadRoutes } from './handlers/uploads';
import { resolveCurrentUser } from './lib/auth';
import { ApiError, fail } from './lib/http';
import { createRouter } from './lib/router';

export { ChatRoom } from './durable/chat-room';

const router = createRouter();
registerAuthRoutes(router);
registerAdminRoutes(router);
registerCourseRoutes(router);
registerBookRoutes(router);
registerChatRoutes(router);
registerClassroomRoutes(router);
registerReservationRoutes(router);
registerFavoriteRoutes(router);
registerPreferenceRoutes(router);
registerProfileRoutes(router);
registerConfigRoutes(router);
registerUploadRoutes(router);
registerBackupRoutes(router);

const ALLOWED_METHODS = 'GET, POST, PUT, PATCH, DELETE, OPTIONS';

// 前后端分离部署：回显请求来源并允许携带会话 Cookie
function applyCors(response: Response, request: Request): Response {
  const origin = request.headers.get('origin');
  if (origin) {
    response.headers.set('access-control-allow-origin', origin);
    response.headers.set('access-control-allow-credentials', 'true');
    response.headers.append('vary', 'Origin');
  }
  response.headers.set('access-control-allow-methods', ALLOWED_METHODS);
  response.headers.set('access-control-allow-headers', 'content-type');
  response.headers.set('access-control-max-age', '86400');
  return response;
}

export default {
  async fetch(request, env): Promise<Response> {
    const startedAt = Date.now();
    const url = new URL(request.url);
    let userId: string | null = null;
    let response: Response;

    try {
      if (request.method === 'OPTIONS') {
        response = new Response(null, { status: 204 });
      } else if (url.pathname.startsWith('/api/parties/')) {
        const partyResponse = await routePartykitRequest(request, env, {
          prefix: 'api/parties',
          onBeforeConnect: (req, lobby) => authenticateChatConnection(req, env, lobby.name),
          onBeforeRequest: () => new Response('Method Not Allowed', { status: 405 }),
        });
        if (!partyResponse) throw new ApiError(404, 'NOT_FOUND', '接口不存在');
        response = partyResponse;
      } else {
        const matched = url.pathname.startsWith('/api/') ? router.match(request.method, url.pathname) : null;
        if (!matched) throw new ApiError(404, 'NOT_FOUND', '接口不存在');
        const { user, sessionHash } = await resolveCurrentUser(request, env);
        userId = user.id;
        response = await matched.handler({ request, env, url, params: matched.params, user, sessionHash });
      }
    } catch (error) {
      response = fail(error);
    }

    // WebSocket 101 升级响应头部不可修改，跳过 CORS 改写
    if (response.status !== 101) applyCors(response, request);
    console.log(
      JSON.stringify({
        level: 'info',
        method: request.method,
        path: url.pathname,
        status: response.status,
        durationMs: Date.now() - startedAt,
        userId,
      }),
    );
    return response;
  },
} satisfies ExportedHandler<Env>;
