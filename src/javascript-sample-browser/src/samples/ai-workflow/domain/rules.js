import { formatMoney } from './models';
export const ErrorCodes = {
  amountInvalid: 'amount_invalid',
  dailyLimitExceeded: 'daily_limit_exceeded',
  insufficientFunds: 'insufficient_funds',
  recipientBlocked: 'recipient_blocked',
  recipientBankUnavailable: 'recipient_bank_unavailable',
  recipientAccountClosed: 'recipient_account_closed',
  recipientVerificationRequired: 'recipient_verification_required',
  coolingOffLimit: 'cooling_off_limit',
  invalidInput: 'invalid_input',
  duplicateAccount: 'duplicate_account',
  notFound: 'not_found'
};
/* ---------- Account numbers ---------- */
const SEPARATOR = /[\s\-()]/g;
export const stripSeparators = (value) => value.replace(SEPARATOR, '');
/** Same number, ignoring spaces, hyphens and brackets. */
export const accountsMatch = (a, b) => stripSeparators(a).toUpperCase() === stripSeparators(b).toUpperCase();
/* ---------- Contacts ---------- */
export const ContactRules = {
  minName: 2,
  maxName: 80,
  minAccount: 6,
  maxAccount: 19,
  invalidNameMessage: 'Enter a name of 2 to 80 characters using letters, spaces, periods, apostrophes or hyphens.',
  invalidAccountMessage: 'Enter an account number of 6 to 19 digits.',
  duplicateAccountMessage: 'This account number is already saved as a contact.',
  notFoundMessage: 'That contact could not be found.'
};
export const isValidName = (name) =>
  name.length >= ContactRules.minName && name.length <= ContactRules.maxName && /^[\p{L} .'-]+$/u.test(name);
export const isValidAccount = (digits) =>
  digits.length >= ContactRules.minAccount && digits.length <= ContactRules.maxAccount && /^[0-9]+$/.test(digits);
export const validateName = (name) =>
  isValidName(name) ? null : { errorCode: ErrorCodes.invalidInput, message: ContactRules.invalidNameMessage };
export const validateAccount = (digits) =>
  isValidAccount(digits) ? null : { errorCode: ErrorCodes.invalidInput, message: ContactRules.invalidAccountMessage };
/* ---------- Transfers ---------- */
export const TransferRules = {
  minAmount: 1,
  maxAmount: 1_000_000,
  dailyLimit: 1_000_000,
  coolingOffDailyLimit: 100_000,
  coolingOffMs: 24 * 60 * 60 * 1000
};
export const isValidAmount = (amount) =>
  Number.isInteger(amount) && amount >= TransferRules.minAmount && amount <= TransferRules.maxAmount;
export const amountInvalidMessage = `Enter an amount from ${formatMoney(TransferRules.minAmount)} to ${formatMoney(TransferRules.maxAmount)} with at most 2 decimal places.`;
/** A contact can receive only the cooling-off limit for 24 hours after it was added or its account changed. */
export function isCoolingOff(contact, now) {
  const since =
    contact.accountChangedAt && contact.accountChangedAt > contact.addedAt ? contact.accountChangedAt : contact.addedAt;
  return now.getTime() < since.getTime() + TransferRules.coolingOffMs;
}
const STATUS_VIOLATIONS = {
  blocked: { errorCode: ErrorCodes.recipientBlocked, message: 'This recipient is blocked. No money was sent.' },
  bankUnavailable: {
    errorCode: ErrorCodes.recipientBankUnavailable,
    message: 'The recipient’s bank is temporarily unavailable. Try again later.'
  },
  accountClosed: {
    errorCode: ErrorCodes.recipientAccountClosed,
    message: 'The recipient’s account is closed. Ask for updated bank details.'
  },
  verificationRequired: {
    errorCode: ErrorCodes.recipientVerificationRequired,
    message: 'Verify this recipient’s bank details before sending money.'
  }
};
/** Checked in this order: amount, daily limit, balance, recipient status, cooling-off. */
export function evaluateTransfer(amount, balance, usedToday, recipient, recipientUsedToday, now) {
  if (!isValidAmount(amount)) return { errorCode: ErrorCodes.amountInvalid, message: amountInvalidMessage };
  const remainingToday = Math.max(0, TransferRules.dailyLimit - usedToday);
  if (amount > remainingToday) {
    return {
      errorCode: ErrorCodes.dailyLimitExceeded,
      message: `This transfer would go over your ${formatMoney(TransferRules.dailyLimit)} daily limit. You can send up to ${formatMoney(remainingToday)} more today.`
    };
  }
  if (amount > balance) {
    return {
      errorCode: ErrorCodes.insufficientFunds,
      message: `Amount exceeds your available balance of ${formatMoney(balance)}.`
    };
  }
  if (!recipient) return null;
  const status = STATUS_VIOLATIONS[recipient.status];
  if (status) return status;
  if (isCoolingOff(recipient, now)) {
    const remaining = Math.max(0, TransferRules.coolingOffDailyLimit - recipientUsedToday);
    if (amount > remaining) {
      return {
        errorCode: ErrorCodes.coolingOffLimit,
        message: `${recipient.name} is a new or recently changed contact, so you can send up to ${formatMoney(TransferRules.coolingOffDailyLimit)} a day to them for the first 24 hours. You can send up to ${formatMoney(remaining)} more today.`
      };
    }
  }
  return null;
}
