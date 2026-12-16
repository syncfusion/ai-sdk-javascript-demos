import { createDiagnosticsSampleRuntime, createGenerationSample, createStructuredSampleRuntime } from './chat/replies';
import { createAiWorkflowRuntime } from './samples/ai-workflow/ui/app';
import { obsSuggestions } from './samples/diagnostics/obs-cases';
import { STARTER_PROMPTS } from './samples/generation/generation';
import { createFallbackSampleRuntime } from './samples/models-fallback/fallback-demo';
import { createToolsSampleRuntime } from './samples/tools-approval/tools-sample';
export const samples = [
  {
    id: 'ai-workflow',
    icon: 'account_tree',
    tag: 'End-to-end flow',
    title: 'All functionalities',
    description: 'Follow a request from prompt to tool approval to the final AI response.',
    chat: {
      placeholder: 'Ask about your balance, spending, transfers or contacts…',
      suggestions: [],
      suggestionsHeader: '',
      create: () => createAiWorkflowRuntime()
    }
  },
  {
    id: 'generation',
    icon: 'stream',
    tag: 'Incremental tokens',
    title: 'Generation and streaming',
    description: 'Watch a response stream in as it is generated, and stop it at any time.',
    chat: {
      placeholder: 'Enter a prompt to stream a response…',
      suggestions: STARTER_PROMPTS.map((s) => s.label),
      suggestionsHeader: 'Example prompts',
      create: createGenerationSample
    }
  },
  {
    id: 'tools-approval',
    icon: 'verified_user',
    tag: 'Human-in-the-loop',
    title: 'Tool calling, authorization, and approval',
    description: 'See how the SDK checks permissions and asks for your approval before a tool runs.',
    chat: {
      placeholder: '',
      suggestions: [],
      suggestionsHeader: '',
      create: createToolsSampleRuntime
    }
  },
  {
    id: 'models-fallback',
    icon: 'swap_horiz',
    tag: 'Resilient routing',
    title: 'Providers, model switching, and fallback',
    description: 'Choose a primary and a fallback model, and see which provider answers when the primary fails.',
    chat: {
      placeholder: '',
      suggestions: [],
      suggestionsHeader: '',
      create: createFallbackSampleRuntime
    }
  },
  {
    id: 'structured-output',
    icon: 'data_object',
    tag: 'Schema validation',
    title: 'Structured output',
    description: 'Generate a schema-validated result and inspect its fields and raw JSON.',
    chat: {
      placeholder: '',
      suggestions: [],
      suggestionsHeader: '',
      create: createStructuredSampleRuntime
    }
  },
  {
    id: 'diagnostics',
    icon: 'monitoring',
    tag: 'Telemetry and evaluation',
    title: 'Observability and evaluation',
    description: 'Send a prompt, then inspect the run: timeline, tokens, cost, and evaluation tests.',
    chat: {
      placeholder: 'Ask anything, then inspect the run…',
      suggestions: obsSuggestions,
      suggestionsHeader: 'Example prompts',
      create: createDiagnosticsSampleRuntime
    }
  }
];
/** First sample, used as the landing route and as the fallback for unknown routes. */
export const defaultSample = samples[0];
export function findSample(id) {
  return samples.find((sample) => sample.id === id);
}
