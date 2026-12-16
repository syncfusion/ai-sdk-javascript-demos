import { modelOptionFields } from '../../components/options';
import { getModelOptions, onConnectionChange, sessionModel, withOptions } from '../../sdk/model-mode';
import { createCheckPanel } from './check-panel';
import { createBillingStore, createOrderStore } from './orders';
import { createToolsRuntime } from './tools';
/** The signed-in identity: one tenant holding both scopes the sample's gated tools need. */
const IDENTITY = { tenantId: 'acme-logistics', scopes: ['billing.refund', 'orders.write'] };
const optionFields = () => [...modelOptionFields()];
/**
 * Tool calling, authorization, and approval. No AI Assist View: the Demo tab shows one prompt, the SDK's permission
 * decision and, when a tool needs it, an approval card that pauses the run (`check-panel.js`).
 */
export function createToolsSampleRuntime() {
  const orders = createOrderStore();
  const billing = createBillingStore();
  let settings = { ...getModelOptions() };
  let runtime;
  // Both stores live for the whole visit, so a new identity or model never resets an order.
  const build = () => {
    const model = withOptions(sessionModel(), () => ({
      temperature: settings.temperature,
      maxOutputTokens: settings.maxOutputTokens
    }));
    runtime = createToolsRuntime(model, orders, billing, IDENTITY);
  };
  build();
  return {
    turns: [],
    respond: async () => undefined,
    options: {
      fields: optionFields(),
      apply: (v) => {
        settings = {
          temperature: Number(v.temperature),
          maxOutputTokens: Number(v.maxOutputTokens)
        };
        build();
      }
    },
    mountDemo(host) {
      const panel = createCheckPanel(() => runtime);
      host.append(panel.element);
      // A new provider (or Disconnect) changes the model behind the runner: stop the current run, then rebuild it.
      const unsubscribe = onConnectionChange(() => {
        panel.stop();
        build();
      });
      return () => {
        unsubscribe();
        panel.destroy();
      };
    }
  };
}
