import http from 'node:http';
import https from 'node:https';
import type { ClientRequest, IncomingMessage } from 'node:http';
import type { CapturedCall, CapturedRequest, InterceptorConfig, InterceptorState, PatchTarget } from './types.js';
import type { Collector } from './collector.js';

const DEFAULTS: Required<InterceptorConfig> = {
  captureRequestBody: true,
  captureResponseBody: true,
  maxBodyLength: 1024 * 100,
  urlFilter: () => true,
};

function truncate(body: string, max: number): string {
  return body.length <= max ? body : body.slice(0, max) + '...';
}

function buildCapturedRequest(method: string, url: string, headers: Record<string, string | string[] | undefined>, body?: string): CapturedRequest {
  let hostname = '', path = '', port: number | undefined, protocol = 'http:';
  try {
    const u = new URL(url);
    hostname = u.hostname; path = u.pathname + u.search; port = u.port ? Number(u.port) : undefined; protocol = u.protocol;
  } catch { path = url; }
  return { method, url, hostname, path, port, protocol, headers, body };
}

function extractArgs(args: IArguments) {
  let method = 'GET', url = '', headers: Record<string, string | string[] | undefined> = {};
  let callback: ((res: IncomingMessage) => void) | undefined;

  for (let i = 0; i < args.length; i++) {
    if (typeof args[i] === 'function') { callback = args[i]; break; }
  }

  const a0 = args[0], a1 = args[1];

  if (typeof a0 === 'string' || a0 instanceof URL) {
    url = typeof a0 === 'string' ? a0 : a0.href;
    if (a1 && typeof a1 === 'object' && !Array.isArray(a1)) {
      method = ((a1 as any).method || 'GET').toUpperCase();
      headers = (a1 as any).headers || {};
    }
  } else if (a0 && typeof a0 === 'object') {
    const o = a0 as any;
    method = (o.method || 'GET').toUpperCase();
    headers = o.headers || {};
    const hp = o.hostname || o.host || 'localhost';
    const pt = o.port ? `:${o.port}` : '';
    const pth = o.path || '/';
    url = `${o.protocol || 'http:'}//${hp}${pt}${pth}`;
  }

  return { method, url, headers, callback };
}

export function createInterceptor(collector: Collector, config: InterceptorConfig = {}) {
  const opts: Required<InterceptorConfig> = { ...DEFAULTS, ...config };
  const state: InterceptorState = { active: false, patchedTargets: [] };

  const origHttp = { request: http.request.bind(http), get: http.get.bind(http) };
  const origHttps = { request: https.request.bind(https), get: https.get.bind(https) };
  const origFetch = typeof globalThis.fetch === 'function' ? globalThis.fetch.bind(globalThis) : null;

  function makePatcher(
    original: (...args: any[]) => ClientRequest,
    protocol: string,
  ) {
    return function patched(this: any, ...args: any[]): ClientRequest {
      const { method, url, headers, callback } = extractArgs(arguments as any);

      if (!opts.urlFilter(url)) {
        return callback ? original.apply(this, args) : original.apply(this, args);
      }

      const startTime = Date.now();
      const reqChunks: Buffer[] = [];
      let statusCode = 0, statusMessage = '';
      let resHeaders: Record<string, string | string[] | undefined> = {};
      const resChunks: Buffer[] = [];

      const wrappedCb = callback
        ? (res: IncomingMessage) => {
            statusCode = res.statusCode ?? 0;
            statusMessage = res.statusMessage ?? '';
            resHeaders = res.headers as Record<string, string | string[] | undefined>;
            if (opts.captureResponseBody) res.on('data', (c: Buffer) => resChunks.push(c));
            res.on('end', () => {
              const duration = Date.now() - startTime;
              const responseBody = resChunks.length ? truncate(Buffer.concat(resChunks).toString(), opts.maxBodyLength) : undefined;
              const requestBody = reqChunks.length ? truncate(Buffer.concat(reqChunks).toString(), opts.maxBodyLength) : undefined;

              collector.add({
                id: '', timestamp: new Date().toISOString(),
                request: buildCapturedRequest(method, url, headers, requestBody),
                response: { statusCode, statusMessage, headers: resHeaders, body: responseBody, duration },
              });
            });
            callback(res);
          }
        : undefined;

      const finalArgs = [...args];
      if (callback) {
        const idx = finalArgs.indexOf(callback);
        finalArgs[idx] = wrappedCb;
      }

      const req = original.apply(this, finalArgs);

      if (opts.captureRequestBody) {
        const origWrite = req.write.bind(req);
        req.write = ((chunk: any, ...rest: any[]): boolean => {
          if (chunk != null) reqChunks.push(Buffer.from(chunk));
          return origWrite(chunk, ...rest);
        }) as typeof req.write;

        const origEnd = req.end.bind(req);
        req.end = ((chunk?: any, ...rest: any[]): ClientRequest => {
          if (chunk != null) reqChunks.push(Buffer.from(chunk));
          return origEnd(chunk, ...rest);
        }) as typeof req.end;
      }

      req.on('error', (err: Error) => {
        const duration = Date.now() - startTime;
        const requestBody = reqChunks.length ? truncate(Buffer.concat(reqChunks).toString(), opts.maxBodyLength) : undefined;
        collector.add({
          id: '', timestamp: new Date().toISOString(),
          request: buildCapturedRequest(method, url, headers, requestBody),
          response: { statusCode: 0, statusMessage: err.message, headers: {}, body: undefined, duration },
        });
      });

      return req;
    };
  }

  function patchHttp() {
    (http as any).request = makePatcher(origHttp.request as any, 'http:');
    (http as any).get = makePatcher(origHttp.get as any, 'http:');
    state.patchedTargets.push('http');
  }

  function patchHttps() {
    (https as any).request = makePatcher(origHttps.request as any, 'https:');
    (https as any).get = makePatcher(origHttps.get as any, 'https:');
    state.patchedTargets.push('https');
  }

  function patchFetch() {
    if (!origFetch) return;
    (globalThis as any).fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      const startTime = Date.now();
      let method = 'GET', reqUrl = '', reqHeaders: Record<string, string> = {};

      if (input instanceof Request) {
        method = input.method; reqUrl = input.url;
        input.headers.forEach((v, k) => reqHeaders[k] = v);
      } else {
        reqUrl = typeof input === 'string' ? input : input instanceof URL ? input.href : '';
        method = init?.method?.toUpperCase() ?? 'GET';
        if (init?.headers) Object.assign(reqHeaders, init.headers as Record<string, string>);
      }

      if (!opts.urlFilter(reqUrl)) return origFetch!(input, init);

      let requestBody: string | undefined;
      if (init?.body && opts.captureRequestBody) {
        requestBody = String(init.body).slice(0, opts.maxBodyLength);
      }

      try {
        const response = await origFetch!(input, init);
        const duration = Date.now() - startTime;
        let responseBody: string | undefined;
        if (opts.captureResponseBody) {
          const c = response.clone();
          responseBody = (await c.text()).slice(0, opts.maxBodyLength);
        }

        collector.add({
          id: '', timestamp: new Date().toISOString(),
          request: buildCapturedRequest(method, reqUrl, reqHeaders, requestBody),
          response: {
            statusCode: response.status, statusMessage: response.statusText,
            headers: Object.fromEntries(response.headers.entries()), body: responseBody, duration,
          },
        });
        return response;
      } catch (err) {
        collector.add({
          id: '', timestamp: new Date().toISOString(),
          request: buildCapturedRequest(method, reqUrl, reqHeaders, requestBody),
          response: { statusCode: 0, statusMessage: (err as Error).message, headers: {}, body: undefined, duration: Date.now() - startTime },
        });
        throw err;
      }
    };
    state.patchedTargets.push('fetch');
  }

  function start(targets: PatchTarget[] = ['http', 'https', 'fetch']) {
    if (state.active) return;
    state.active = true;
    if (targets.includes('http')) patchHttp();
    if (targets.includes('https')) patchHttps();
    if (targets.includes('fetch')) patchFetch();
  }

  function stop() {
    if (!state.active) return;
    if (state.patchedTargets.includes('http')) { (http as any).request = origHttp.request; (http as any).get = origHttp.get; }
    if (state.patchedTargets.includes('https')) { (https as any).request = origHttps.request; (https as any).get = origHttps.get; }
    if (state.patchedTargets.includes('fetch') && origFetch) (globalThis as any).fetch = origFetch;
    state.patchedTargets = [];
    state.active = false;
  }

  return { start, stop, state };
}
