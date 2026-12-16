/** Tenant-scoped order records. One store per mounted sample, so a revisit starts clean. */
export function createOrderStore() {
  return new Map([
    [
      '84920',
      {
        id: '84920',
        tenant: 'acme-logistics',
        customer: 'Marcus Vance',
        service: 'Standard Ground',
        status: 'In transit',
        items: 3,
        deliveryDate: 'Tomorrow',
        address: { line1: '1042 Industrial Parkway', line2: 'Ste 400', city: 'Seattle', region: 'WA', postal: '98101' },
        hub: 'SEA-04 (Pacific Hub)'
      }
    ],
    [
      '55120',
      {
        id: '55120',
        tenant: 'globex',
        customer: 'R. Patel',
        service: 'Express',
        status: 'Packed',
        items: 1,
        deliveryDate: 'Friday',
        address: { line1: '9 Mill Lane', city: 'York', region: 'NY', postal: '10001' },
        hub: 'NYC-02'
      }
    ]
  ]);
}
/** Billing orders for the refund scenario. One store per mounted sample, so a revisit starts clean. */
export function createBillingStore() {
  return new Map([
    ['ORD-88421', { id: 'ORD-88421', tenant: 'acme-logistics', customer: 'Marcus Vance', paidUsd: 90, refundedUsd: 0 }]
  ]);
}
export const formatAddress = (a) =>
  a ? `${a.line1}${a.line2 ? `, ${a.line2}` : ''}, ${a.city}, ${a.region} ${a.postal}` : 'Unknown';
