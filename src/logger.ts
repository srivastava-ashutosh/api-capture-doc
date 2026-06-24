import type { CapturedCall, LoggerConfig } from './types.js';

const C = {
  reset: '\x1B[0m',
  dim: '\x1B[2m',
  green: '\x1B[32m',
  yellow: '\x1B[33m',
  red: '\x1B[31m',
  cyan: '\x1B[36m',
} as const;

export class CallLogger {
  private cfg: Required<LoggerConfig>;

  constructor(config: LoggerConfig = {}) {
    this.cfg = {
      logRequests: config.logRequests ?? true,
      logResponses: config.logResponses ?? true,
      logErrors: config.logErrors ?? true,
      colors: config.colors ?? true,
    };
  }

  onCall(call: CapturedCall): void {
    if (this.cfg.logRequests) this.logRequest(call);
    if (this.cfg.logResponses) this.logResponse(call);
  }

  private clr(code: string, s: string) {
    return this.cfg.colors ? `${code}${s}${C.reset}` : s;
  }

  private logRequest(call: CapturedCall) {
    const method = this.clr(C.cyan, call.request.method.padEnd(6));
    console.log(`  ${method} ${this.clr(C.dim, call.request.url)}`);
  }

  private logResponse(call: CapturedCall) {
    const { statusCode } = call.response;
    const color = statusCode >= 500 ? C.red : statusCode >= 400 ? C.yellow : C.green;
    const status = this.clr(color, String(statusCode));
    const dur = this.clr(C.dim, `${call.response.duration}ms`);
    console.log(`  ${' '.repeat(6)} ${status} ${dur}`);

    if (this.cfg.logErrors && statusCode >= 400 && call.response.body) {
      console.error(`  ${this.clr(C.red, '  Body:')} ${call.response.body.slice(0, 300)}`);
    }
  }
}
