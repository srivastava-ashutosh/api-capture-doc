// ──────────────────────────────────────────────────────────────
// Core types for api-capture-doc
// ──────────────────────────────────────────────────────────────

export interface CapturedRequest {
  method: string;
  url: string;
  hostname: string;
  path: string;
  port: number | undefined;
  protocol: string;
  headers: Record<string, string | string[] | undefined>;
  body?: string;
}

export interface CapturedResponse {
  statusCode: number;
  statusMessage: string;
  headers: Record<string, string | string[] | undefined>;
  body?: string;
  duration: number;
}

export interface CapturedCall {
  id: string;
  timestamp: string;
  request: CapturedRequest;
  response: CapturedResponse;
}

export interface InterceptorConfig {
  captureRequestBody?: boolean;
  captureResponseBody?: boolean;
  maxBodyLength?: number;
  urlFilter?: (url: string) => boolean;
}

export interface LoggerConfig {
  logRequests?: boolean;
  logResponses?: boolean;
  logErrors?: boolean;
  colors?: boolean;
}

export interface DocServerConfig {
  title?: string;
  version?: string;
  description?: string;
}

export interface CapturedEndpoint {
  method: string;
  path: string;
  hits: number;
  lastCalled: string;
  queryParams: Set<string>;
  responseStatuses: Set<number>;
  sampleRequestBody?: string;
  sampleResponseBody?: string;
}

export type PatchTarget = 'http' | 'https' | 'fetch';

export interface InterceptorState {
  active: boolean;
  patchedTargets: PatchTarget[];
}
