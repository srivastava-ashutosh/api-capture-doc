import http from 'node:http';
import { Collector, CallLogger, createInterceptor, DocRegistry, DocServer } from '../src/index.js';

async function main() {
  // 1. Create a collector to store intercepted calls
  const collector = new Collector(1000);

  // 2. Attach a real-time logger
  const logger = new CallLogger({ logRequests: true, logResponses: true, colors: true });
  collector.onCall((call) => logger.onCall(call));

  // 3. Start intercepting all http / https / fetch
  const interceptor = createInterceptor(collector, {
    captureRequestBody: true,
    captureResponseBody: true,
    maxBodyLength: 5000,
  });
  interceptor.start(['http', 'https', 'fetch']);

  console.log('\n  🔍 Interceptor active — making API calls...\n');

  // 4. Make real API calls via different mechanisms
  const viaHttp = () => new Promise<void>((resolve, reject) => {
    http.get('http://jsonplaceholder.typicode.com/users/1', (res) => {
      let data = '';
      res.on('data', (c) => { data += c; });
      res.on('end', () => resolve());
    }).on('error', reject);
  });

  const viaFetch = async () => {
    const r = await fetch('https://jsonplaceholder.typicode.com/posts?userId=1');
    await r.json();
  };

  const viaPost = async () => {
    const r = await fetch('https://jsonplaceholder.typicode.com/posts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'foo', body: 'bar', userId: 1 }),
    });
    await r.json();
  };

  await viaHttp();
  await viaFetch();
  await viaPost();

  // 5. Print auto-generated Markdown documentation
  const registry = new DocRegistry(collector);
  console.log('\n  ─── MARKDOWN DOCUMENTATION ───\n');
  console.log(registry.toMarkdown({
    title: 'JSONPlaceholder API (Auto-Captured)',
    version: '1.0.0',
  }));

  // 6. Start live Swagger UI server
  const server = new DocServer(registry, {
    title: 'Intercepted API Calls',
    version: '1.0.0',
    description: `Auto-generated from ${collector.getCalls().length} intercepted calls.`,
  });
  server.serveDocs(4000);

  // 7. Auto-stop after 2 minutes
  setTimeout(() => {
    interceptor.stop();
    console.log('\n  🛑 Interceptor stopped.\n');
  }, 120_000);
}

main().catch(console.error);
