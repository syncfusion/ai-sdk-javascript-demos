import { ErrorCodes as BankErrors } from '../domain/rules';
export const ToolNames = {
  searchTransactions: 'search_transactions',
  spendingSummary: 'spending_summary',
  compareSpending: 'compare_spending',
  listRecurringPayments: 'list_recurring_payments',
  getStatement: 'get_statement',
  findContact: 'find_contact',
  selectContact: 'select_contact',
  sendMoney: 'send_money',
  addContact: 'add_contact',
  updateContact: 'update_contact',
  deleteContact: 'delete_contact',
  getAccountSummary: 'get_account_summary',
  getReceiveDetails: 'get_receive_details'
};
export const ErrorCodes = {
  ...BankErrors,
  ambiguousMatch: 'ambiguous_match',
  contactNotResolved: 'contact_not_resolved',
  secureInputMissing: 'secure_input_missing',
  deniedByCustomer: 'denied_by_customer',
  reviewExpired: 'review_expired',
  historyReadOnly: 'history_read_only',
  transferFailed: 'transfer_failed'
};
const MAX_MESSAGE = 200;
export const success = (data) => JSON.stringify({ ok: true, data });
export const failure = (code, message) => ({
  text: JSON.stringify({ ok: false, error: { code, message: message.slice(0, MAX_MESSAGE) } }),
  failed: true
});
export function parseEnvelope(text) {
  if (typeof text !== 'string') return undefined;
  // The guardrails' injection shield wraps tool results as <untrusted_data_… source="tool:…">…</untrusted_data_…>.
  const inner = /^\s*<untrusted_data_[^>]*>([\s\S]*)<\/untrusted_data_[^>]*>\s*$/.exec(text)?.[1] ?? text;
  try {
    return JSON.parse(inner);
  } catch {
    return undefined;
  }
}
export const REVIEW_LIFETIME_MS = 5 * 60 * 1000;
export const ACCOUNT_REF_PREFIX = 'sec_';
export const REVIEW_KIND_BY_TOOL = {
  [ToolNames.selectContact]: 'contactChoice',
  [ToolNames.sendMoney]: 'transfer',
  [ToolNames.addContact]: 'contactAdd',
  [ToolNames.updateContact]: 'contactEdit',
  [ToolNames.deleteContact]: 'contactDelete'
};
/* ---------- Contact resolution ledger ---------- */
/** Contacts the customer has pinned down in this conversation (unique match, card choice or a new contact). */
export function createContactLedger() {
  const confirmed = new Map();
  const add = (conversationId, contactId) => {
    let set = confirmed.get(conversationId);
    if (!set) confirmed.set(conversationId, (set = new Set()));
    set.add(contactId);
  };
  return {
    confirmUnique: add,
    confirmSelected: add,
    isConfirmed: (conversationId, contactId) => confirmed.get(conversationId)?.has(contactId) ?? false,
    remove(conversationId, contactId) {
      const set = confirmed.get(conversationId);
      if (set?.delete(contactId) && set.size === 0) confirmed.delete(conversationId);
    },
    clear: (conversationId) => {
      confirmed.delete(conversationId);
    }
  };
}
/* ---------- Secure input vault ---------- */
/**
 * Account numbers typed on a review card. The model and the transcript only ever see the `sec_…` reference; the number
 * is read once by the tool and then dropped.
 */
export function createSecureInputVault(now = Date.now) {
  const entries = new Map();
  const sweep = () => {
    const t = now();
    for (const [ref, entry] of entries) if (t >= entry.expiresAt) entries.delete(ref);
  };
  return {
    put(accountNumber, lifetimeMs = REVIEW_LIFETIME_MS) {
      sweep();
      const bytes = crypto.getRandomValues(new Uint8Array(16));
      const ref = ACCOUNT_REF_PREFIX + Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
      entries.set(ref, { value: accountNumber, expiresAt: now() + lifetimeMs });
      return ref;
    },
    take(ref) {
      sweep();
      const entry = entries.get(ref);
      entries.delete(ref);
      return entry?.value ?? null;
    }
  };
}
