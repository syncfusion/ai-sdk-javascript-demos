/** Masked user text and final answers only. The last six turns are sent; the window always starts with the customer. */
export function createConversationMemory(maxTurns = 6) {
  let messages = [];
  let currentAgent;
  let lastAssistantText;
  return {
    get currentAgent() {
      return currentAgent;
    },
    get lastAssistantText() {
      return lastAssistantText;
    },
    addUser(text) {
      messages.push({ role: 'user', content: text });
    },
    addAssistant(text, agent) {
      messages.push({ role: 'assistant', content: text });
      lastAssistantText = text;
      if (agent) currentAgent = agent;
    },
    history() {
      let start = Math.max(0, messages.length - maxTurns * 2);
      if (start < messages.length && messages[start].role !== 'user') start++;
      return messages.slice(start);
    },
    clear() {
      messages = [];
      currentAgent = undefined;
      lastAssistantText = undefined;
    }
  };
}
/** One memory per chat thread: `use(id)` points the memory at that thread, so switching chats switches what the model remembers. */
export function createThreadMemory(maxTurns = 6) {
  const threads = new Map();
  let current = createConversationMemory(maxTurns);
  return {
    get currentAgent() {
      return current.currentAgent;
    },
    get lastAssistantText() {
      return current.lastAssistantText;
    },
    addUser: (text) => current.addUser(text),
    addAssistant: (text, agent) => current.addAssistant(text, agent),
    history: () => current.history(),
    clear: () => current.clear(),
    use(id) {
      let next = threads.get(id);
      if (!next) {
        next = createConversationMemory(maxTurns);
        threads.set(id, next);
      }
      current = next;
    },
    drop(id) {
      threads.delete(id);
    }
  };
}
