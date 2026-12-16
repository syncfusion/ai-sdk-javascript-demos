import { tool } from '@syncfusion/ai-contract';

/** The service-status tool shared by the Providers and Observability samples. */
export function statusTool(name) {
  return tool({
    name,
    description: 'Report the status of a named service.',
    inputSchema: { type: 'object', properties: { service: { type: 'string' } }, required: ['service'] },
    execute: (args) => JSON.stringify({ service: String(args.service ?? 'unknown'), status: 'healthy' })
  });
}
