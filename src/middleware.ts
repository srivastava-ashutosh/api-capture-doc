import type { IncomingMessage, ServerResponse } from 'node:http';
import type { CapturedCall } from './types.js';

export function captureMiddleware(collector: { add: (call: CapturedCall) => void }) {
  return (req: IncomingMessage, res: ServerResponse, next: () => void): void => {
    const startTime = Date.now();
    const reqChunks: Buffer[] = [];
    const resChunks: Buffer[] = [];

    req.on('data', (c: Buffer) => reqChunks.push(c));

    const origWrite = res.write.bind(res);
    res.write = ((chunk: any, ...args: any[]): boolean => {
      if (chunk) resChunks.push(Buffer.from(chunk));
      return origWrite(chunk, ...args);
    }) as typeof res.write;

    const origEnd = res.end.bind(res);
    res.end = ((chunk?: any, ...args: any[]): ServerResponse<IncomingMessage> => {
      if (chunk) resChunks.push(Buffer.from(chunk));
      const duration = Date.now() - startTime;
      const encrypted = (req.socket as any)?.encrypted;
      const protocol = encrypted ? 'https:' : 'http:';

      collector.add({
        id: '', timestamp: new Date().toISOString(),
        request: {
          method: req.method ?? 'GET',
          url: `${protocol}//${req.headers.host ?? 'localhost'}${req.url ?? '/'}`,
          hostname: req.headers.host ?? 'localhost',
          path: req.url ?? '/',
          port: undefined,
          protocol,
          headers: req.headers as Record<string, string | string[] | undefined>,
          body: reqChunks.length ? Buffer.concat(reqChunks).toString() : undefined,
        },
        response: {
          statusCode: res.statusCode,
          statusMessage: res.statusMessage || '',
          headers: res.getHeaders() as Record<string, string | string[] | undefined>,
          body: resChunks.length ? Buffer.concat(resChunks).toString() : undefined,
          duration,
        },
      });

      return origEnd(chunk, ...args);
    }) as typeof res.end;

    next();
  };
}
