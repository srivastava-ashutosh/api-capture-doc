# api-capture-doc

Intercept all HTTP(S) API calls in a Node.js application, log them in real-time, and auto-generate OpenAPI documentation with a live Swagger UI.

## Features

- **Zero-config interception** — monkey-patches `http`/`https`/`fetch` to capture every outgoing call
- **Real-time logging** — color-coded console output showing method, URL, status, and timing
- **Auto-generated docs** — produces OpenAPI 3.0 spec and Markdown from observed traffic
- **Live Swagger UI** — serves interactive documentation at `/docs` on any port
- **Incoming capture** — Express middleware to also document APIs your app serves
- **Dual ESM/CJS** — works with both `import` and `require`

## Quick Start

```bash
npm install api-capture-doc
```

```ts
import { Collector, CallLogger, createInterceptor, DocRegistry, DocServer } from 'api-capture-doc'

const collector = new Collector()
collector.onCall(new CallLogger().onCall)

const interceptor = createInterceptor(collector)
interceptor.start()
// All http/https/fetch calls are now tracked automatically

// Later — generate docs and serve Swagger UI:
new DocServer(new DocRegistry(collector)).serveDocs(4000)
// Opens http://localhost:4000/docs
```

## API

### `Collector(maxCalls?)`
In-memory store for intercepted calls. Emits events when new calls arrive.

### `createInterceptor(collector, config?)`
Returns `{ start(targets?), stop(), state }`. Monkey-patches `http`, `https`, and/or `fetch`.

### `DocRegistry(collector)`
- `toOpenApiSpec(config?)` — returns OpenAPI 3.0 spec object
- `toMarkdown(config?)` — returns Markdown string

### `DocServer(registry, config?)`
- `serveDocs(port?)` — starts Express with Swagger UI

### `captureMiddleware(collector)`
Express middleware to capture incoming API requests.

## Scripts

| Command | Description |
|---------|-------------|
| `npm run build` | Build ESM + CJS + declarations |
| `npm run example` | Run the demo against JSONPlaceholder |
| `npm run typecheck` | TypeScript validation |

## License

MIT
