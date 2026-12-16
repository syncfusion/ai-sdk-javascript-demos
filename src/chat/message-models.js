/** Maps seeded turns onto the component's prompt collection. */
export function toPromptModels(turns) {
  return turns.map((turn) => ({ ...turn }));
}
