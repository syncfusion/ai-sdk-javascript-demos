import { tool } from '@syncfusion/ai-contract';
import { SfRunner, isStepCount } from '@syncfusion/ai-core';
import { createAuthorization, GATED } from './authorization';
import { EMPLOYEES, TICKETS } from './directory-data';
export const SERVER = 'logistics';
export const MAX_TOOL_ROUNDS = 4;
export const USER_ID = 'dispatcher-01';
export function createTools(orders, billing, log) {
  const orderId = { type: 'string', pattern: '^[0-9]{5}$', description: 'Order number without #' };
  return [
    tool({
      name: 'process_order_refund',
      description: 'Refund part or all of a paid order and post a note to the billing channel.',
      toolReversibility: 'irreversible-external',
      inputSchema: {
        type: 'object',
        additionalProperties: false,
        required: ['orderId', 'amountUsd', 'reason'],
        properties: {
          orderId: { type: 'string', pattern: '^ORD-\\d{5}$', description: 'Billing order id, such as ORD-88421' },
          amountUsd: { type: 'number', exclusiveMinimum: 0, maximum: 500 },
          reason: { type: 'string', minLength: 5 }
        }
      },
      execute: (args) => {
        log.invoked.push('process_order_refund');
        const o = billing.get(String(args.orderId));
        if (!o) return { text: `Order ${String(args.orderId)} was not found.`, failed: true };
        const amount = Number(args.amountUsd);
        if (o.refundedUsd + amount > o.paidUsd)
          return { text: `Refund exceeds the amount paid ($${o.paidUsd}).`, failed: true };
        o.refundedUsd += amount;
        // Notifying the billing channel is simulated; the result says so.
        return JSON.stringify({
          orderId: o.id,
          refundedUsd: amount,
          totalRefundedUsd: o.refundedUsd,
          billingChannel: 'notified (simulated)'
        });
      }
    }),
    tool({
      name: 'lookup_order',
      description: 'Find an order by its five-digit number.',
      inputSchema: { type: 'object', properties: { orderId }, required: ['orderId'] },
      execute: (args) => {
        log.invoked.push('lookup_order');
        const o = orders.get(String(args.orderId));
        return o
          ? JSON.stringify({
              id: o.id,
              customer: o.customer,
              service: o.service,
              status: o.status,
              items: o.items,
              deliveryDate: o.deliveryDate,
              address: o.address,
              hub: o.hub
            })
          : { text: `Order ${String(args.orderId)} was not found.`, failed: true };
      }
    }),
    tool({
      name: 'track_shipment',
      description: 'Show the shipment status of an order.',
      inputSchema: { type: 'object', properties: { orderId }, required: ['orderId'] },
      execute: (args) => {
        log.invoked.push('track_shipment');
        const o = orders.get(String(args.orderId));
        return o
          ? JSON.stringify({ orderId: o.id, status: o.status, hub: o.hub, deliveryDate: o.deliveryDate })
          : { text: 'Order not found.', failed: true };
      }
    }),
    tool({
      name: 'lookup_ticket',
      description: 'Find an IT support ticket by its id, such as SR-4567.',
      inputSchema: {
        type: 'object',
        properties: { ticketId: { type: 'string', pattern: '^SR-[0-9]{4}$' } },
        required: ['ticketId']
      },
      execute: (args) => {
        log.invoked.push('lookup_ticket');
        const t = TICKETS.find((x) => x.id === String(args.ticketId));
        return t ? JSON.stringify(t) : { text: `Ticket ${String(args.ticketId)} was not found.`, failed: true };
      }
    }),
    tool({
      name: 'lookup_employee',
      description: 'Find an employee by id, such as E1042.',
      inputSchema: {
        type: 'object',
        properties: { employeeId: { type: 'string', pattern: '^E[0-9]{4}$' } },
        required: ['employeeId']
      },
      execute: (args) => {
        log.invoked.push('lookup_employee');
        const e = EMPLOYEES.find((x) => x.id === String(args.employeeId));
        return e ? JSON.stringify(e) : { text: `Employee ${String(args.employeeId)} was not found.`, failed: true };
      }
    }),
    tool({
      name: 'update_shipping_address',
      description: 'Change the delivery address of an order. Look the order up first.',
      toolReversibility: 'compensatable',
      compensatingToolName: 'update_shipping_address',
      inputSchema: {
        type: 'object',
        required: ['orderId', 'line1', 'city', 'region', 'postal'],
        properties: {
          orderId,
          line1: { type: 'string', minLength: 3 },
          city: { type: 'string', minLength: 2 },
          region: { type: 'string', pattern: '^[A-Z]{2}$', description: 'Two-letter state code' },
          postal: { type: 'string', pattern: '^[0-9]{5}$' }
        }
      },
      execute: (args) => {
        log.invoked.push('update_shipping_address');
        const o = orders.get(String(args.orderId));
        if (!o) return { text: 'Order not found.', failed: true };
        const before = { ...o.address };
        o.address = {
          line1: String(args.line1),
          city: String(args.city),
          region: String(args.region),
          postal: String(args.postal)
        };
        return JSON.stringify({ orderId: o.id, before, after: o.address });
      }
    })
  ];
}
export const TOOLS_INSTRUCTIONS =
  'You are a logistics and billing support agent. Rules: ' +
  '0) To refund an order, call process_order_refund with the order id (ORD-12345), the amount in US dollars and a short reason, in the same turn, with no other text. After the result, confirm the refund in one sentence. ' +
  '1) Never write any text in a turn where you call lookup_order; call it silently. ' +
  '2) To change an address, first call lookup_order, then in the next turn write one short sentence such as "I found order #N. Review the address change before I apply it." and call update_shipping_address in that same turn. ' +
  '3) Use only values the user gave. If a required value such as the postal code is missing, still call the tool with what you have; never invent or guess a value. ' +
  '4) Never ask for approval in text: the system asks. 5) If a tool reports a failure, tell the user plainly and do not retry it. ' +
  '6) For a plain lookup, after the result summarize it in one or two sentences. ' +
  '7) If the user wants to update a delivery address but gives no new address, ask only "What would you like to change?" and call no tool. ' +
  '8) Use track_shipment for shipment status, lookup_ticket for tickets and lookup_employee for employees. Never claim to cancel, expedite, assign or close anything: those actions are not available yet, say so.';
/** One runner per identity. The identity is set here by the application, never by the model. */
export function createToolsRuntime(provider, orders, billing, options) {
  const log = { invoked: [] };
  const reasons = new Map();
  const identity = { tenantId: options.tenantId, userId: USER_ID, scopes: new Set(options.scopes) };
  const tools = createTools(orders, billing, log);
  const runner = new SfRunner({
    provider,
    tools,
    identity,
    authorization: createAuthorization(orders, billing, reasons),
    instructions: TOOLS_INSTRUCTIONS,
    stopWhen: isStepCount(MAX_TOOL_ROUNDS + 1),
    isSpanTimingEnabled: true
  });
  return {
    orders,
    billing,
    log,
    runner,
    identity,
    reasons,
    ledger: createApprovalLedger(identity),
    toolCount: tools.length
  };
}
const keyOf = (p) => `${p.runId}:${p.toolCallId}:${JSON.stringify(p.input)}`;
export function createApprovalLedger(initiator) {
  const open = new Set();
  return {
    open: (p) => {
      open.add(keyOf(p));
    },
    settle: (p, approver, wanted) => {
      if (approver.tenantId !== initiator.tenantId || approver.userId !== initiator.userId)
        return { approved: false, status: 'forbidden' };
      const status = open.delete(keyOf(p)) ? 'ok' : 'stale';
      return { approved: wanted && status === 'ok', status };
    },
    get size() {
      return open.size;
    }
  };
}
export { GATED };
