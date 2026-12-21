// Pure checkout rules, shared by checkoutOrder (src/server/order/actions.ts).
// Kept out of the "use server" module so they are not exposed as endpoints.

export interface CheckoutPayment {
  method: string;
  amount: number;
  reference?: string;
}

/** Orders in these states can still be paid. PAID/CANCELLED/MERGED/SPLIT cannot. */
export const PAYABLE_ORDER_STATUSES = ["OPEN", "SENT"];

// Amounts are currency values; ignore sub-unit floating point noise.
const EPSILON = 0.5;

export class CheckoutError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CheckoutError";
  }
}

/**
 * Validates the submitted payments against the order total and returns the
 * payments to record, which always add up exactly to the total.
 *
 * - Every amount must be a positive, finite number with a payment method.
 * - The payments must cover the total; less is rejected.
 * - Paying more is only possible in cash (the cashier hands back change): the
 *   change is taken off the cash payments so the recorded cash matches what
 *   stays in the drawer. Card/transfer/e-wallet payments above the total are
 *   rejected.
 * - A zero-total order (e.g. COMP) needs no payment.
 */
export function normalizeCheckoutPayments(total: number, payments: CheckoutPayment[]): CheckoutPayment[] {
  if (!Number.isFinite(total) || total < 0) throw new CheckoutError("Invalid order total");

  for (const p of payments) {
    if (!p || typeof p.method !== "string" || p.method.trim() === "") {
      throw new CheckoutError("Payment method is required");
    }
    if (typeof p.amount !== "number" || !Number.isFinite(p.amount) || p.amount <= 0) {
      throw new CheckoutError("Payment amounts must be positive numbers");
    }
  }

  if (total <= EPSILON && payments.length === 0) return [];

  const paid = payments.reduce((s, p) => s + p.amount, 0);
  if (paid + EPSILON < total) throw new CheckoutError("Payments do not cover the order total");

  let change = paid - total;
  if (change <= EPSILON) return payments.map(p => ({ ...p }));

  const cash = payments.filter(p => p.method === "CASH").reduce((s, p) => s + p.amount, 0);
  if (change > cash + EPSILON) throw new CheckoutError("Only cash payments can exceed the order total");

  // Take the change off the cash payments, last one first.
  const result = payments.map(p => ({ ...p }));
  for (let i = result.length - 1; i >= 0 && change > 0; i--) {
    if (result[i].method !== "CASH") continue;
    const cut = Math.min(result[i].amount, change);
    result[i].amount -= cut;
    change -= cut;
  }
  return result.filter(p => p.amount > 0);
}
