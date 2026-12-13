// Test-only entry point for exercising delivery failure over real loopback sockets.
import worker from '../index';
import type { Env } from '../env';

export { OfficeRoomDurableObject } from '../index';

export default {
  ...worker,
  fetch(request: Request, env: Env, ctx: ExecutionContext) {
    if (new URL(request.url).pathname !== '/api/commands' || request.headers.get('X-QA-World-Publish') !== 'fail') {
      return worker.fetch(request, env, ctx);
    }
    const namespace = env.OFFICE_ROOM;
    const rejectPublication = new Proxy(namespace, {
      get(target, key) {
        if (key !== 'getByName') return Reflect.get(target, key, target);
        return (name: string) => {
          const room = target.getByName(name);
          return new Proxy(room, {
            get(stub, method) {
              if (method === 'publishCommittedWorldEvents') {
                return async () => {
                  throw new Error('Injected world publication failure');
                };
              }
              return Reflect.get(stub, method, stub);
            },
          });
        };
      },
    });
    return worker.fetch(request, { ...env, OFFICE_ROOM: rejectPublication }, ctx);
  },
} satisfies ExportedHandler<Env>;
