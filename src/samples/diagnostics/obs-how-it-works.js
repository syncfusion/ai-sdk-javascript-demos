/**
 * The stages this sample walks through, in the same `Stage` shape the Complete AI Workflow explainer uses. Each tag names
 * an SDK API (linked from `api-catalog.js`) and the sample files that call it; `scripts/obs-view.test.js` checks both.
 */
export const OBS_STAGES = [
  {
    title: 'Prompt and run',
    why: 'You cannot measure or score what you cannot replay: every answer starts as one recorded run.',
    purpose: 'Send the prompt through a runner so the SDK records what happened.',
    how: 'Create an SfRunner with isSpanTimingEnabled, iterate runStreaming and keep the RunRecord from run.completed.',
    apis: ['SfRunner', 'runStreaming', 'RunRecord'],
    files: ['obs-run.js']
  },
  {
    title: 'Telemetry spans',
    why: 'A slow or failing answer needs a place to look: which model, which tool, how long.',
    purpose: 'Read the timed steps of the run: model calls, tool calls, router hops and guardrails.',
    how: 'Read record.spans. Each RunSpan has a kind, a state, a start offset, a duration and token counts. Show metadata only.',
    apis: ['RunSpan'],
    files: ['obs-trace.js', 'obs-run.js']
  },
  {
    title: 'Cost',
    why: 'Tokens are the bill. Without a price per call, nobody sees which prompt is expensive.',
    purpose: 'Turn token counts into an estimated cost in USD for each model call and each run.',
    how: "Keep a price per model in a ModelPricingTable and multiply it by the call's token counts.",
    apis: ['ModelPricingTable'],
    files: ['../../sdk/cost.js']
  },
  {
    title: 'Evaluation',
    why: 'A good-looking answer can still be wrong, leak data or be too slow.',
    purpose: 'Run evaluation tests against the answer and the run record, then score them.',
    how: 'Call a scorer such as PiiLeakAbsenceScorer with the record: it returns a RunScore (scorerId, passed, score, reason). Weight the scores and compare with a threshold.',
    apis: [
      'RunScore',
      'PiiLeakAbsenceScorer',
      'GroundednessScorer',
      'RunStatusSpanScorer',
      'ToolCallEquivalenceScorer'
    ],
    files: ['obs-eval.js']
  }
];
