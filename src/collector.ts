import { randomUUID } from 'node:crypto';
import type { CapturedCall, CapturedEndpoint, CapturedRequest } from './types.js';

export class Collector {
  private calls: CapturedCall[] = [];
  private readonly maxCalls: number;
  private readonly listeners = new Set<(call: CapturedCall) => void>();

  constructor(maxCalls = 2000) {
    this.maxCalls = maxCalls;
  }

  add(call: CapturedCall): void {
    this.calls.push(call);
    if (this.calls.length > this.maxCalls) this.calls.shift();
    for (const fn of this.listeners) fn(call);
  }

  onCall(fn: (call: CapturedCall) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  getCalls(): readonly CapturedCall[] {
    return this.calls;
  }

  clear(): void {
    this.calls = [];
  }

  getEndpoints(): CapturedEndpoint[] {
    const map = new Map<string, CapturedEndpoint>();

    for (const call of this.calls) {
      const key = `${call.request.method}:${call.request.path}`;
      let ep = map.get(key);
      if (!ep) {
        const [base] = call.request.path.split('?');
        ep = {
          method: call.request.method,
          path: base,
          hits: 0,
          lastCalled: call.timestamp,
          queryParams: new Set(),
          responseStatuses: new Set(),
        };
        map.set(key, ep);
      }

      ep.hits++;
      if (call.timestamp > ep.lastCalled) ep.lastCalled = call.timestamp;

      const qmark = call.request.path.indexOf('?');
      if (qmark >= 0) {
        for (const part of call.request.path.slice(qmark + 1).split('&')) {
          const [name] = part.split('=');
          if (name) ep.queryParams.add(decodeURIComponent(name));
        }
      }

      if (call.request.body && !ep.sampleRequestBody) ep.sampleRequestBody = call.request.body;
      if (call.response.body && !ep.sampleResponseBody) ep.sampleResponseBody = call.response.body;
      ep.responseStatuses.add(call.response.statusCode);
    }

    return [...map.values()];
  }
}
