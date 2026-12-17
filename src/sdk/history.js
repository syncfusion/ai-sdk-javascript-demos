/** The run input: the whole conversation, current prompt last. The SDK keeps no history of its own. */
export function toRunInput(args) {
  const messages = (args.messages ?? [])
    .filter((m) => m.role === 'user' || m.role === 'assistant')
    .map((m) => ({ role: m.role, content: m.content }));
  return messages.length ? messages : [{ role: 'user', content: args.prompt ?? '' }];
}
