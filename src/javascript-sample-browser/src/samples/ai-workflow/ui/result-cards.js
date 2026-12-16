import { STATUS_TEXT, formatMoney, last4 } from '../domain/models';
import { stripSeparators } from '../domain/rules';
import { button, facts, h, plainDate } from './dom';
import { qrSurface, spendingSurface } from './a2ui-messages';
import { surfaceElement } from '../../../a2ui/surface';
import './a2ui-components';
/** The key of a card's A2UI surface: its part id. */
const keyOf = (ctx, kind) => `${kind}:${ctx.part?.uiId ?? crypto.randomUUID()}`;
const dollars = (n) => formatMoney(Math.round(n * 100));
function card(title, className = '') {
  const root = h('section', `bk-card ${className}`.trim(), null, { role: 'group', 'aria-label': title });
  root.append(h('div', 'bk-card__title', title));
  return root;
}
export function createResultTemplates(bank) {
  return {
    'bank-spending': (ctx) => {
      const { data } = ctx;
      const range = `${plainDate(data.fromDate)} to ${plainDate(data.toDate)}`;
      const what = data.category ?? data.merchant;
      // A question about one category or merchant gets its own total, not a chart of everything else.
      if (what) {
        const root = card(`${what} spending · ${range}`);
        if (!data.count) {
          root.append(h('p', 'bk-muted', `No settled ${what} purchases in this period.`));
          return [root];
        }
        root.append(
          h('div', 'bk-card__total', dollars(Math.abs(data.total))),
          facts([
            ['Purchases', String(data.count)],
            ['Average purchase', dollars(Math.abs(data.total) / data.count)]
          ])
        );
        return [root];
      }
      const root = card(`Spending ${range}`, 'bk-card--chart');
      root.append(h('div', 'bk-card__total', `${dollars(Math.abs(data.total))} total`));
      // Spending comes back as signed debits; the chart shows sizes.
      const groups = data.groups.slice(0, 8);
      if (!groups.length) {
        root.append(h('p', 'bk-muted', 'No settled purchases in this period.'));
        return [root];
      }
      const host = h('div', 'bk-chart');
      root.append(host);
      // The chart is an A2UI surface (JSON), drawn by the component source's A2UI renderer in a self-mounting element. The component
      // re-renders this template while a reply streams: the drawn chart is put back at once as a still and the live chart
      // is moved in by the element (see mountSurface).
      const key = keyOf(ctx, 'chart');
      const messages = spendingSurface(key.replace(/[^\w-]/g, '-'), groups);
      host.append(surfaceElement(key, messages));
      // The same numbers as text, for screen readers.
      const table = h('ul', 'bk-sr-only');
      for (const g of groups) table.append(h('li', '', `${g.key}: ${dollars(Math.abs(g.amount))}`));
      root.append(table);
      return [root];
    },
    'bank-spending-compare': ({ data }) => {
      const what = data.category ?? data.merchant;
      const root = card(`${what ? `${what} spending` : 'Spending'} compared`);
      const verdict =
        data.direction === 'same'
          ? 'No change'
          : `${dollars(Math.abs(data.change))} ${data.direction === 'up' ? 'more' : 'less'}${data.changePercent === null ? '' : ` (${Math.abs(data.changePercent)}%)`}`;
      root.append(h('div', 'bk-card__total', verdict));
      const row = (w) => [
        `${plainDate(w.fromDate)} to ${plainDate(w.toDate)}`,
        `${dollars(w.spent)} · ${w.count} purchase${w.count === 1 ? '' : 's'}`
      ];
      root.append(facts([row(data.current), row(data.previous)]));
      return [root];
    },
    'bank-recurring': ({ data }) => {
      const root = card('Regular payments');
      root.append(h('div', 'bk-card__total', `About ${dollars(data.estimatedMonthlyTotal)} a month`));
      const list = h('ul', 'bk-rows');
      for (const p of data.items.slice(0, 8)) {
        const row = h('li', 'bk-row');
        const left = h('div', 'bk-row__main');
        left.append(
          h('span', 'bk-row__name', p.merchant),
          h(
            'span',
            'bk-row__sub',
            `${p.cadence[0].toUpperCase()}${p.cadence.slice(1)} · last ${plainDate(p.lastCharged)} · next about ${plainDate(p.nextExpected)}`
          )
        );
        row.append(left, h('span', 'bk-row__amount', dollars(-p.amount)));
        list.append(row);
      }
      root.append(list);
      return [root];
    },
    'bank-statement': ({ data }) => {
      const root = card(`Statement · ${plainDate(data.fromDate)} to ${plainDate(data.toDate)}`);
      root.append(h('div', 'bk-card__total', `${data.net < 0 ? 'Down' : 'Up'} ${dollars(Math.abs(data.net))}`));
      const line = (label, v) => [label, `${dollars(v.amount)} · ${v.count}`];
      const rows = [
        line('Money in', data.moneyIn),
        line('Purchases', data.purchases),
        line('Transfers sent', data.transfersSent)
      ];
      if (data.pending.count)
        rows.push(['Pending', `${dollars(Math.abs(data.pending.amount))} · ${data.pending.count} not counted yet`]);
      root.append(facts(rows));
      return [root];
    },
    'bank-transactions': ({ data }) => {
      const root = card(
        `${data.count} transaction${data.count === 1 ? '' : 's'} · ${plainDate(data.fromDate)} to ${plainDate(data.toDate)}`
      );
      // One headline figure: what went out, or what came in when nothing went out.
      if (data.totalDebit < 0) root.append(h('div', 'bk-card__total', `${dollars(Math.abs(data.totalDebit))} spent`));
      else if (data.totalCredit > 0) root.append(h('div', 'bk-card__total', `${dollars(data.totalCredit)} received`));
      const list = h('ul', 'bk-rows');
      for (const t of data.items.slice(0, 8)) {
        const row = h('li', 'bk-row');
        const left = h('div', 'bk-row__main');
        left.append(
          h('span', 'bk-row__name', t.merchant),
          h('span', 'bk-row__sub', `${plainDate(t.date)} · ${t.category}${t.status === 'pending' ? ' · Pending' : ''}`)
        );
        row.append(
          left,
          h(
            'span',
            t.amount < 0 ? 'bk-row__amount' : 'bk-row__amount is-credit',
            formatMoney(Math.round(t.amount * 100), true)
          )
        );
        list.append(row);
      }
      root.append(list);
      if (data.items.length > 8 || data.truncated)
        root.append(h('a', 'bk-link', 'See all in History', { href: '#/ai-workflow/app/history' }));
      return [root];
    },
    'bank-contacts': ({ data }) => {
      const root = card(data.matches.length === 1 ? 'Contact' : `${data.matches.length} contacts`);
      const list = h('ul', 'bk-rows');
      for (const c of data.matches) {
        const row = h('li', 'bk-row');
        const left = h('div', 'bk-row__main');
        left.append(
          h('span', 'bk-row__name', c.name),
          h('span', 'bk-row__sub', `**** ${c.accountLast4}${c.coolingOff ? ' · New contact' : ''}`)
        );
        row.append(left, h('span', `bk-status is-${c.status}`, STATUS_TEXT[c.status]));
        list.append(row);
      }
      root.append(list);
      return [root];
    },
    'bank-account': () => {
      const a = bank.account;
      const limit = bank.dailyLimit();
      const root = card('Account summary');
      root.append(
        h('div', 'bk-card__total', formatMoney(a.balance)),
        facts([
          ['Account', last4(stripSeparators(a.accountNumber))],
          ['Daily transfer limit', `${formatMoney(limit.limit)} · ${formatMoney(limit.remaining)} left today`]
        ])
      );
      return [root];
    },
    /** Read from the bank, not the tool result: the full number appears only on this card. */
    'bank-receive': (ctx) => {
      const a = bank.account;
      const root = card('Receive money', 'bk-card--receive');
      const body = h('div', 'bk-receive');
      const key = keyOf(ctx, 'qr');
      const qr = surfaceElement(
        key,
        qrSurface(
          key.replace(/[^\w-]/g, '-'),
          `bank:${a.bankName};name:${a.holderName};account:${a.accountNumber};routing:${a.routingNumber}`
        )
      );
      body.append(
        facts([
          ['Name', a.holderName],
          ['Bank', a.bankName],
          ['Account number', a.accountNumber],
          ['Routing number', a.routingNumber],
          ['IFSC', a.ifsc]
        ]),
        qr
      );
      root.append(body);
      return [root];
    },
    'bank-transfer-result': ({ data }) => {
      const root = card('Sent', 'bk-card--success');
      root.append(
        h('div', 'bk-card__total', dollars(data.amount)),
        facts([
          ['To', `${data.recipientName} **** ${data.accountLast4}`],
          ['Reference', data.transactionId],
          ['Balance', dollars(data.balanceAfter)],
          ['Left to send today', dollars(data.dailyLimit.remaining)]
        ])
      );
      return [root];
    },
    'bank-contact-result': ({ data }) => {
      const title =
        data.action === 'added' ? 'Contact saved' : data.action === 'updated' ? 'Contact updated' : 'Contact deleted';
      const root = card(title, 'bk-card--success');
      const rows = [['Name', data.name]];
      if (data.accountLast4) rows.push(['Account', `**** ${data.accountLast4}`]);
      root.append(facts(rows));
      if (data.coolingOffUntil)
        root.append(
          h(
            'p',
            'bk-note',
            `New account details can receive up to ${formatMoney(100_000)} a day until ${plainDate(data.coolingOffUntil)}.`
          )
        );
      if (data.action === 'deleted') root.append(h('p', 'bk-note', 'Past transfers stay in your history.'));
      return [root];
    },
    /** Refusals, the setup card and settings-related failures. The card is non-blocking: the assistant host handles the button click. */
    'bank-notice': ({ data }) => {
      const root = h('section', `bk-notice is-${data.tone}`, null, { role: data.tone === 'error' ? 'alert' : 'note' });
      root.append(
        h('span', `e-icons ${data.tone === 'refusal' ? 'e-circle-info' : 'e-warning'} bk-notice__icon`, null, {
          'aria-hidden': 'true'
        }),
        h('p', 'bk-notice__text', data.text)
      );
      if (data.actionLabel)
        root.append(button(data.actionLabel, 'e-btn e-outline', undefined, { 'data-action': 'settings' }));
      return [root];
    }
  };
}
