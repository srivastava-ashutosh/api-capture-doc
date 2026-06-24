import express from 'express';
import swaggerUi from 'swagger-ui-express';
import type { DocRegistry } from './registry.js';
import type { DocServerConfig } from './types.js';

export class DocServer {
  private registry: DocRegistry;
  private config: DocServerConfig;

  constructor(registry: DocRegistry, config: DocServerConfig = {}) {
    this.registry = registry;
    this.config = { title: 'API Documentation', version: '1.0.0', ...config };
  }

  serveDocs(port = 3000): void {
    const app = express();
    const spec = this.registry.toOpenApiSpec(this.config);

    app.use('/docs', swaggerUi.serve, swaggerUi.setup(spec));
    app.get('/openapi.json', (_req, res) => res.json(spec));

    app.listen(port, () => {
      console.log(`\n  📖 Swagger UI  → http://localhost:${port}/docs`);
      console.log(`  📄 OpenAPI     → http://localhost:${port}/openapi.json\n`);
    });
  }
}
