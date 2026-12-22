export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const res = await env.ASSETS.fetch(request);
    if (res.status === 404 && !url.pathname.startsWith('/assets/') && !url.pathname.includes('.')) {
      return env.ASSETS.fetch(new Request(new URL('/', url), request));
    }
    return res;
  },
};
