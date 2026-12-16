import { createObservabilityRuntime } from '../samples/diagnostics/obs-view';
import { createGenerationRuntime } from '../samples/generation/generation-runtime';
import { createStructuredSampleRuntime } from '../samples/structured-output/structured-runtime';
export const createGenerationSample = () => createGenerationRuntime();
export { createStructuredSampleRuntime };
export const createDiagnosticsSampleRuntime = createObservabilityRuntime;
