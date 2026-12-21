import { beforeEach, describe, expect, it, vi } from "vitest";

const { authMock, db } = vi.hoisted(() => ({
  authMock: vi.fn(),
  db: {
    cashRegister: { findFirst: vi.fn(), findUnique: vi.fn(), create: vi.fn(), update: vi.fn() },
    payment: { aggregate: vi.fn() },
  },
}));

vi.mock("@/lib/auth", () => ({ auth: authMock }));
vi.mock("@/lib/db", () => ({ db }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn() }));

import { closeCashRegister, openCashRegister } from "./actions";

function signInAs(id: string) {
  authMock.mockResolvedValue({ user: { id, username: id, role: "Cashier", permissions: '["order.*","payments.*"]', scopes: '["order","cash"]' }, expires: "2099-01-01" });
}

beforeEach(() => {
  vi.clearAllMocks();
  signInAs("cashier-1");
});

describe("closeCashRegister", () => {
  it("counts only the cash payments linked to this register", async () => {
    db.cashRegister.findUnique.mockResolvedValue({
      id: "register-A",
      status: "OPEN",
      openingBalance: 100,
      transactions: [{ type: "INCOME", amount: 40 }, { type: "EXPENSE", amount: 15 }],
    });
    db.payment.aggregate.mockResolvedValue({ _sum: { amount: 350 } });

    await closeCashRegister("register-A", { closingBalance: 470 });

    // Scoped by register, so sales on another register open at the same time
    // (e.g. register-B) are not included.
    expect(db.payment.aggregate).toHaveBeenCalledWith({
      _sum: { amount: true },
      where: { cashRegisterId: "register-A", method: "CASH", status: "COMPLETED" },
    });
    // expected = opening 100 + cash sales 350 + petty income 40 - petty expense 15
    expect(db.cashRegister.update).toHaveBeenCalledWith({
      where: { id: "register-A" },
      data: expect.objectContaining({ expectedBalance: 475, discrepancy: -5, closedBy: "cashier-1", status: "CLOSED" }),
    });
  });

  it("treats a register without cash sales as zero sales", async () => {
    db.cashRegister.findUnique.mockResolvedValue({ id: "register-A", status: "OPEN", openingBalance: 100, transactions: [] });
    db.payment.aggregate.mockResolvedValue({ _sum: { amount: null } });

    await closeCashRegister("register-A", { closingBalance: 100 });

    expect(db.cashRegister.update).toHaveBeenCalledWith({
      where: { id: "register-A" },
      data: expect.objectContaining({ expectedBalance: 100, discrepancy: 0 }),
    });
  });

  it("refuses to close a register twice", async () => {
    db.cashRegister.findUnique.mockResolvedValue({ id: "register-A", status: "CLOSED", openingBalance: 100, transactions: [] });

    await expect(closeCashRegister("register-A", { closingBalance: 100 })).rejects.toThrow("already closed");
    expect(db.cashRegister.update).not.toHaveBeenCalled();
  });
});

describe("openCashRegister", () => {
  it("opens a register for the signed-in user", async () => {
    db.cashRegister.findFirst.mockResolvedValue(null);
    db.cashRegister.create.mockResolvedValue({ id: "register-A" });

    await expect(openCashRegister({ openingBalance: 100 })).resolves.toEqual({ id: "register-A" });
    expect(db.cashRegister.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ openingBalance: 100, userId: "cashier-1", status: "OPEN" }),
    });
  });

  it("refuses a second open register for the same user, so cash is never ambiguous", async () => {
    db.cashRegister.findFirst.mockResolvedValue({ id: "register-A" });

    await expect(openCashRegister({ openingBalance: 100 })).rejects.toThrow("already have an open cash register");
    expect(db.cashRegister.create).not.toHaveBeenCalled();
  });
});
