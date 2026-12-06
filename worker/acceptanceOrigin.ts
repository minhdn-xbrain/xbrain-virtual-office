// Isolated acceptance Preview only. Production and the ordinary develop Preview do not import this module.
export const ACCEPTANCE_PREVIEW_ORIGIN =
  'https://develop-acceptance-xbrain-virtual-office.dangnhatminh09032002.workers.dev';

export function acceptanceOriginAllowed(request: Pick<Request, 'url'>): boolean {
  const candidate = request.url;
  if (!candidate.startsWith(ACCEPTANCE_PREVIEW_ORIGIN + '/')) return false;
  try {
    const url = new URL(candidate);
    return url.origin === ACCEPTANCE_PREVIEW_ORIGIN && !url.username && !url.password && !url.hash;
  } catch {
    return false;
  }
}

export function wrapAcceptanceFetch<E, C>(
  dispatch: (request: Request, env: E, context: C) => Response | Promise<Response>,
): (request: Request, env: E, context: C) => Response | Promise<Response> {
  return (request, env, context) => {
    if (!acceptanceOriginAllowed(request)) {
      return new Response(null, {
        status: 404,
        headers: { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' },
      });
    }
    return dispatch(request, env, context);
  };
}
