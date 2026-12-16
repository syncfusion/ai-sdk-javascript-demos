import { singleSurface } from '../../a2ui/messages';
import { formatMoney } from './structured';
const str = (v) => (typeof v === 'string' ? v : v === undefined || v === null ? '' : String(v));
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
/** The view model for a schema id, or undefined for a schema this layer does not know. */
export function toViewModel(schemaId, value) {
  switch (schemaId) {
    case 'invoice-extraction':
      return {
        component: 'InvoiceSummary',
        invoiceNumber: str(value.invoiceNumber),
        vendor: str(value.vendor),
        dueDate: str(value.dueDate),
        amount: formatMoney(num(value.totalAmount), str(value.currency))
      };
    case 'ticket':
      return {
        component: 'TicketSummary',
        customerName: str(value.customerName),
        email: str(value.email),
        requestType: str(value.requestType),
        priority: str(value.priority),
        summary: str(value.summary)
      };
    case 'booking':
      return {
        component: 'BookingSummary',
        guestName: str(value.guestName),
        destination: str(value.destination),
        checkIn: str(value.checkIn),
        checkOut: str(value.checkOut),
        travelers: num(value.travelers),
        hotel: str(value.hotel)
      };
    case 'invoice-lines': {
      const currency = str(value.currency);
      const items = Array.isArray(value.lineItems) ? value.lineItems : [];
      const rows = items.map((i) => ({
        description: str(i.description),
        quantity: num(i.quantity),
        unitPrice: formatMoney(num(i.unitPrice), currency),
        lineTotal: formatMoney(num(i.quantity) * num(i.unitPrice), currency)
      }));
      return {
        component: 'InvoiceLineItems',
        invoiceNumber: str(value.invoiceNumber),
        vendor: str(value.vendor),
        currency,
        rows,
        total: formatMoney(num(value.total), currency)
      };
    }
    default:
      return undefined;
  }
}
/** `createSurface` then `updateComponents`: one root component named after the view model, its fields as props. */
export function structuredSurface(surfaceId, viewModel) {
  const { component, ...props } = viewModel;
  return singleSurface(surfaceId, { component, ...props });
}
