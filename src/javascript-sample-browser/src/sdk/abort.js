const running = new Map();
export function startRun(messageId) {
  const controller = new AbortController();
  if (messageId) running.set(messageId, controller);
  return controller.signal;
}
export function stopRun(messageId) {
  if (messageId) {
    running.get(messageId)?.abort();
    running.delete(messageId);
  }
}
export const endRun = (messageId) => {
  if (messageId) running.delete(messageId);
};
