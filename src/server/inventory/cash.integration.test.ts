import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { closeCashRegister, createPettyTransaction, openCashRegister } from "./actions";

// Regression coverage for cash-register closing against a real Postgres DB:
// the expected balance must include the cash taken in through sales while the
// register was open (it used to be hardcoded to 0).
//
// Requires a seeded DB (DATABASE_URL). See vitest.integration.config.ts header.

const AREA_ID = "area-integration-cash";
const TABLE_ID = "t-integration-cash";
const ORDER_PREFIX = "o-integration-cash-";

let adminUserId: string;
const orderIds: string[] = [];
const registerIds: string[] = [];

async function paidOrder(suffix: string, payments: { method: string; amount: number; paidAt: Date; status?: string }[], orderStatus = "PAID") {
  const id = `${ORDER_PREFIX}${suffix}`;
  orderIds.push(id);
  await db.order.create({
    data: {
      id,
      orderNumber: 900000 + orderIds.length,
      tableId: TABLE_ID,
      status: orderStatus,
      totalAmount: payments.reduce((s, p) => s + p.amount, 0),
      payments: {
        create: payments.map(p => ({ method: p.method, amount: p.amount, status: p.status ?? "COMPLETED", paidAt: p.paidAt })),
      },
    },
  });
}

beforeAll(async () => {
  const admin = await db.user.findUniqueOrThrow({ where: { username: "admin" } });
  adminUserId = admin.id;
  // Act as the real seeded admin so FK columns (userId/closedBy) are valid.
  vi.mocked(auth as unknown as () => Promise<unknown>).mockResolvedValue({
    user: { id: adminUserId, username: "admin", role: "Admin", permissions: '["*"]', scopes: '["*"]' },
    expires: "2099-01-01T00:00:00.000Z",
  });
  await db.area.create({ data: { id: AREA_ID, name: "Integration cash", type: "NORMAL" } });
  await db.table.create({ data: { id: TABLE_ID, name: "Cash test", areaId: AREA_ID } });
});

afterAll(async () => {
  await db.pettyTransaction.deleteMany({ where: { cashRegisterId: { in: registerIds } } });
  await db.cashRegister.deleteMany({ where: { id: { in: registerIds } } });
  await db.payment.deleteMany({ where: { orderId: { in: orderIds } } });
  await db.order.deleteMany({ where: { id: { in: orderIds } } });
  await db.table.deleteMany({ where: { id: TABLE_ID } });
  await db.area.deleteMany({ where: { id: AREA_ID } });
});

describe("Fechamento de caixa", () => {
  it("soma as vendas em dinheiro feitas com o caixa aberto no saldo esperado", async () => {
    const before = new Date(Date.now() - 60 * 60 * 1000);
    // Cash sale before the register opened: must not count.
    await paidOrder("before", [{ method: "CASH", amount: 999, paidAt: before }]);

    const register = await openCashRegister({ openingBalance: 100 });
    registerIds.push(register.id);
    expect(register.userId).toBe(adminUserId);

    const during = new Date();
    // Counts: completed CASH payments of a PAID order (split cash + transfer).
    await paidOrder("mixed", [
      { method: "CASH", amount: 300, paidAt: during },
      { method: "BANK_TRANSFER", amount: 700, paidAt: during },
    ]);
    await paidOrder("cash", [{ method: "CASH", amount: 50, paidAt: during }]);
    // Never counted: non-completed payment, cancelled order, e-wallet.
    await paidOrder("pending", [{ method: "CASH", amount: 400, paidAt: during, status: "PENDING" }]);
    await paidOrder("cancelled", [{ method: "CASH", amount: 80, paidAt: during }], "CANCELLED");
    await paidOrder("momo", [{ method: "MOMO", amount: 60, paidAt: during }]);

    await createPettyTransaction({ cashRegisterId: register.id, type: "INCOME", category: "MISC", amount: 40 });
    await createPettyTransaction({ cashRegisterId: register.id, type: "EXPENSE", category: "MISC", amount: 15 });

    // opening 100 + cash sales (300 + 50) + petty income 40 - petty expense 15 = 475
    await closeCashRegister(register.id, { closingBalance: 470 });

    const closed = await db.cashRegister.findUniqueOrThrow({ where: { id: register.id } });
    expect(closed.status).toBe("CLOSED");
    expect(closed.expectedBalance).toBe(475);
    expect(closed.discrepancy).toBe(-5);
    expect(closed.closedBy).toBe(adminUserId);
    expect(closed.closedAt).not.toBeNull();

    await expect(closeCashRegister(register.id, { closingBalance: 470 })).rejects.toThrow("already closed");
  });
});
