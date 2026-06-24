import type { CapturedEndpoint, DocServerConfig } from './types.js';
import type { Collector } from './collector.js';

export class DocRegistry {
  private readonly collector: Collector;

  constructor(collector: Collector) {
    this.collector = collector;
  }

  toOpenApiSpec(config: DocServerConfig = {}): Record<string, unknown> {
    const endpoints = this.collector.getEndpoints();
    const paths: Record<string, Record<string, unknown>> = {};

    for (const ep of endpoints) {
      const pKey = normalizePath(ep.path);
      const method = ep.method.toLowerCase();
      if (!paths[pKey]) paths[pKey] = {};

      if (paths[pKey][method]) {
        mergeOp(paths[pKey][method] as any, ep);
      } else {
        paths[pKey][method] = epToOp(ep);
      }
    }

    return {
      openapi: '3.0.3',
      info: {
        title: config.title ?? 'Captured API Documentation',
        version: config.version ?? '1.0.0',
        description: config.description ?? `Auto-generated from ${endpoints.length} intercepted endpoint(s).`,
      },
      paths,
    };
  }

  toMarkdown(config: DocServerConfig = {}): string {
    const eps = this.collector.getEndpoints();
    const lines: string[] = [
      `# ${config.title ?? 'Captured API Documentation'}`,
      '',
      `> Version ${config.version ?? '1.0.0'} — ${eps.length} endpoint(s) captured`,
      '',
    ];
    if (config.description) { lines.push(config.description); lines.push(''); }

    lines.push('| Method | Path | Hits | Last Called |');
    lines.push('|--------|------|------|-------------|');
    for (const ep of eps) {
      lines.push(`| ${ep.method} | \`${ep.path}\` | ${ep.hits} | ${new Date(ep.lastCalled).toLocaleString()} |`);
    }
    lines.push('');

    for (const ep of eps) {
      lines.push(`### ${ep.method} \`${ep.path}\``, '');
      lines.push(`**Hits:** ${ep.hits} | **Last Called:** ${new Date(ep.lastCalled).toLocaleString()}`, '');

      if (ep.queryParams.size) {
        lines.push('**Query Parameters:**', '');
        for (const p of ep.queryParams) lines.push(`- \`${p}\``);
        lines.push('');
      }
      if (ep.responseStatuses.size) {
        lines.push('**Response Statuses:**', '');
        for (const s of ep.responseStatuses) lines.push(`- **${s}**`);
        lines.push('');
      }
      if (ep.sampleRequestBody) {
        lines.push('**Sample Request Body:**', '', '```json', pretty(ep.sampleRequestBody), '```', '');
      }
      if (ep.sampleResponseBody) {
        lines.push('**Sample Response Body:**', '', '```json', pretty(ep.sampleResponseBody), '```', '');
      }
    }
    return lines.join('\n');
  }
}

function normalizePath(p: string): string {
  const [base] = p.split('?');
  return base.split('/').map(s => {
    if (/^\d+$/.test(s)) return '{id}';
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s)) return '{uuid}';
    if (/^[0-9a-f]{24}$/i.test(s)) return '{oid}';
    return s;
  }).join('/');
}

function epToOp(ep: CapturedEndpoint) {
  const parameters: Record<string, unknown>[] = [];
  for (const name of ep.queryParams) parameters.push({ name, in: 'query', required: false, schema: { type: 'string' } });

  const responses: Record<string, unknown> = {};
  for (const sc of ep.responseStatuses) responses[String(sc)] = { description: sc >= 400 ? 'Error' : 'Success' };
  if (!Object.keys(responses).length) responses['200'] = { description: 'Success' };

  return { summary: `${ep.method} ${ep.path}`, parameters, responses, tags: [ep.method] };
}

function mergeOp(target: any, ep: CapturedEndpoint) {
  for (const name of ep.queryParams) {
    if (!target.parameters.some((p: any) => p.name === name)) target.parameters.push({ name, in: 'query', required: false, schema: { type: 'string' } });
  }
  for (const sc of ep.responseStatuses) {
    const k = String(sc);
    if (!target.responses[k]) target.responses[k] = { description: sc >= 400 ? 'Error' : 'Success' };
  }
}

function pretty(s: string): string {
  try { return JSON.stringify(JSON.parse(s), null, 2); } catch { return s; }
}
