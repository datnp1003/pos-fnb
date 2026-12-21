import { beforeEach, describe, expect, it, vi } from "vitest";

const { authMock, db, tx } = vi.hoisted(() => {
  const tx = {
    order: { updateMany: vi.fn() },
    payment: { create: vi.fn() },
    cashFlow: { create: vi.fn() },
    cashRegister: { findFirst: vi.fn() },
  };
  return {
    authMock: vi.fn(),
    tx,
    db: {
      order: { findUnique: vi.fn() },
      systemModule: { findFirst: vi.fn(), findUnique: vi.fn() },
      $transaction: vi.fn(async (fn: (t: typeof tx) => unknown) => fn(tx)),
    },
  };
});

vi.mock("@/lib/auth", () => ({ auth: authMock }));
vi.mock("@/lib/db", () => ({ db }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn() }));
vi.mock("@/server/settings/actions", () => ({ isSystemModuleEnabled: vi.fn(async () => false) }));
vi.mock("@/server/recipe/actions", () => ({ autoDeductStockForOrder: vi.fn() }));
vi.mock("@/server/reports/print-actions", () => ({ createPrintJob: vi.fn(async () => ({ success: true })) }));

import { checkoutOrder } from "./actions";
import { CheckoutError, normalizeCheckoutPayments } from "./checkout";

const roles = {
  cashier: { permissions: '["order.*","payments.*"]', scopes: '["order","cash"]' },
  waiter: { permissions: '["order.open","order.item_add","order.send"]', scopes: '["order"]' },
  // A role built in the settings screen: order create/edit, no "payments".
  uiCashier: { permissions: '["order.view","order.create","order.edit"]', scopes: '["order"]' },
};

function signInAs(role: keyof typeof roles) {
  authMock.mockResolvedValue({ user: { id: `${role}-id`, username: role, role, ...roles[role] }, expires: "2099-01-01" });
}

const openOrder = {
  id: "order-1",
  status: "SENT",
  type: "NORMAL",
  totalAmount: 450000,
  orderNumber: 42,
  orderNumberSuffix: null,
  table: { areaId: "area-1" },
};

beforeEach(() => {
  vi.clearAllMocks();
  db.order.findUnique.mockResolvedValue(openOrder);
  tx.order.updateMany.mockResolvedValue({ count: 1 });
  tx.cashRegister.findFirst.mockResolvedValue(null);
});

describe("normalizeCheckoutPayments", () => {
  it("records exact payments as given", () => {
    expect(normalizeCheckoutPayments(100, [{ method: "CASH", amount: 60 }, { method: "MOMO", amount: 40 }])).toEqual([
      { method: "CASH", amount: 60 },
      { method: "MOMO", amount: 40 },
    ]);
  });

  it("rejects payments below the total", () => {
    expect(() => normalizeCheckoutPayments(100, [{ method: "CASH", amount: 99 }])).toThrow("do not cover");
    expect(() => normalizeCheckoutPayments(100, [])).toThrow(CheckoutError);
  });

  it("takes the change off the cash so the drawer amount is recorded", () => {
    expect(normalizeCheckoutPayments(450000, [{ method: "CASH", amount: 500000 }])).toEqual([{ method: "CASH", amount: 450000 }]);
    expect(normalizeCheckoutPayments(100, [{ method: "BANK_TRANSFER", amount: 50 }, { method: "CASH", amount: 70 }])).toEqual([
      { method: "BANK_TRANSFER", amount: 50 },
      { method: "CASH", amount: 50 },
    ]);
  });

  it("rejects non-cash overpayment", () => {
    expect(() => normalizeCheckoutPayments(100, [{ method: "BANK_TRANSFER", amount: 150 }])).toThrow("Only cash");
  });

  it("rejects invalid amounts and methods", () => {
    for (const amount of [0, -5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => normalizeCheckoutPayments(100, [{ method: "CASH", amount }])).toThrow("positive");
    }
    expect(() => normalizeCheckoutPayments(100, [{ method: " ", amount: 100 }])).toThrow("method");
  });

  it("allows a zero-total order without payments", () => {
    expect(normalizeCheckoutPayments(0, [])).toEqual([]);
  });
});

describe("checkoutOrder", () => {
  it("does not let the seeded Waiter take payments", async () => {
    signInAs("waiter");
    await expect(checkoutOrder("order-1", [{ method: "CASH", amount: 450000 }])).rejects.toThrow("Forbidden");
    expect(db.$transaction).not.toHaveBeenCalled();
  });

  it("lets a role with order write access from the settings screen take payments", async () => {
    signInAs("uiCashier");
    await checkoutOrder("order-1", [{ method: "CASH", amount: 450000 }]);
    expect(tx.payment.create).toHaveBeenCalledTimes(1);
  });

  it("records payments, status and cash flow under the signed-in user in one transaction", async () => {
    signInAs("cashier");
    await checkoutOrder("order-1", [{ method: "CASH", amount: 500000 }]);

    expect(db.$transaction).toHaveBeenCalledTimes(1);
    expect(tx.order.updateMany).toHaveBeenCalledWith({
      where: { id: "order-1", status: { in: ["OPEN", "SENT"] } },
      data: expect.objectContaining({ status: "PAID", userId: "cashier-id" }),
    });
    expect(tx.payment.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ orderId: "order-1", method: "CASH", amount: 450000, status: "COMPLETED", cashRegisterId: null }),
    });
    expect(tx.cashFlow.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ amount: 450000, referenceId: "order-1", userId: "cashier-id" }),
    });
  });

  it("refuses to pay an order that is already paid", async () => {
    signInAs("cashier");
    db.order.findUnique.mockResolvedValue({ ...openOrder, status: "PAID" });
    await expect(checkoutOrder("order-1", [{ method: "CASH", amount: 450000 }])).rejects.toThrow("cannot be paid");
    expect(tx.payment.create).not.toHaveBeenCalled();
  });

  it("adds no payment when a concurrent checkout closed the order first", async () => {
    signInAs("cashier");
    tx.order.updateMany.mockResolvedValue({ count: 0 });
    await expect(checkoutOrder("order-1", [{ method: "CASH", amount: 450000 }])).rejects.toThrow("already paid");
    expect(tx.payment.create).not.toHaveBeenCalled();
    expect(tx.cashFlow.create).not.toHaveBeenCalled();
  });

  it("rejects an amount below the order total before writing anything", async () => {
    signInAs("cashier");
    await expect(checkoutOrder("order-1", [{ method: "CASH", amount: 400000 }])).rejects.toThrow("do not cover");
    expect(db.$transaction).not.toHaveBeenCalled();
  });

  it("links cash payments to the paying user's open register, not other payment methods", async () => {
    signInAs("cashier");
    tx.cashRegister.findFirst.mockResolvedValue({ id: "register-A" });
    await checkoutOrder("order-1", [{ method: "BANK_TRANSFER", amount: 150000 }, { method: "CASH", amount: 300000 }]);

    expect(tx.cashRegister.findFirst).toHaveBeenCalledWith({
      where: { userId: "cashier-id", status: "OPEN" },
      select: { id: true },
    });
    expect(tx.payment.create).toHaveBeenCalledWith({ data: expect.objectContaining({ method: "BANK_TRANSFER", cashRegisterId: null }) });
    expect(tx.payment.create).toHaveBeenCalledWith({ data: expect.objectContaining({ method: "CASH", cashRegisterId: "register-A" }) });
  });
});
