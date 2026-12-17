export const STAGES = [
  {
    title: 'Prompt guard',
    why: 'A prompt can carry an injection attempt or personal data, and a model would act on both.',
    purpose: 'Check the prompt and block or mask risky input before any model sees it.',
    how: 'Create an SfGuardrails with your rules and run each prompt through it before routing.',
    apis: ['SfGuardrails'],
    files: ['ai/governance.js']
  },
  {
    title: 'Router',
    why: 'Sending every request to one agent with every tool is slower, costlier and riskier.',
    purpose: 'Pick only the specialist agents the request needs.',
    how: 'Make one short run call whose reply is a small JSON decision, or answer greetings with a plain rule.',
    apis: ['run'],
    files: ['ai/agents.js']
  },
  {
    title: 'Specialist agent',
    why: 'One agent holding every instruction and tool mixes concerns and widens what a mistake can touch.',
    purpose: 'Give each task area its own instructions and its own tools.',
    how: 'Create an SfRunner per agent, iterate runStreaming and handle each RunUpdate as it arrives.',
    apis: ['SfRunner', 'runStreaming', 'RunUpdate'],
    files: ['ai/agents.js', 'ai/orchestrator.js']
  },
  {
    title: 'Tools',
    why: 'A model can only write text. Tools are how it reads data or changes the bank.',
    purpose: 'Expose exactly the actions an agent may take, with checked inputs.',
    how: 'Define each tool with tool(): a name, a description, an input schema and a handler.',
    apis: ['tool'],
    files: ['ai/tools.js']
  },
  {
    title: 'Approval',
    why: 'Moving money cannot be undone, so the customer, not the model, has to decide.',
    purpose: 'Pause risky tool calls until the customer approves or declines.',
    how: 'Mark the tool in ToolAuthorizationEnforcer, show a review card, then continue with resumeStreaming under the same run id.',
    apis: ['ToolAuthorizationEnforcer', 'resumeStreaming'],
    files: ['ai/governance.js', 'ai/orchestrator.js']
  },
  {
    title: 'Audit trail',
    why: 'Later you need to show who approved what, and a plain log can be edited.',
    purpose: 'Keep a tamper-evident record of every tool decision and approval.',
    how: 'Give the governance setup a ComplianceAuditInMemorySink, and swap in a durable sink in production.',
    apis: ['ComplianceAuditInMemorySink'],
    files: ['ai/governance.js']
  }
];
