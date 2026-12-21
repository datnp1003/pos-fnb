import { beforeEach, describe, expect, it, vi } from "vitest";

// ── Mocks: no database or Next.js runtime is needed ──────────────────────────
const { authMock, db } = vi.hoisted(() => {
  const model = () => ({
    findMany: vi.fn(),
    findUnique: vi.fn(),
    findFirst: vi.fn(),
    aggregate: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  });
  return {
    authMock: vi.fn(),
    db: {
      user: model(),
      product: model(),
      payment: model(),
      order: model(),
      cashRegister: model(),
      pettyTransaction: model(),
      cashFlow: model(),
    },
  };
});

vi.mock("./auth", () => ({ auth: authMock }));
vi.mock("@/lib/auth", () => ({ auth: authMock }));
vi.mock("@/lib/db", () => ({ db }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn() }));

import {
  AuthorizationError,
  authErrorStatus,
  hasModuleAccess,
  hasWriteAccess,
  requireModule,
  requireUser,
  requireWrite,
} from "./authz";
import { closeCashRegister, createCashFlow, openCashRegister } from "@/server/inventory/actions";
import { checkoutOrder } from "@/server/order/actions";
import { createUser, getProducts, getUsers } from "@/server/settings/actions";

// Roles exactly as prisma/seed.ts creates them.
const roles = {
  admin: { permissions: '["*"]', scopes: '["*"]' },
  manager: {
    permissions: '["reports.view","settings.*","inventory.*","cash.view"]',
    scopes: '["reports","settings","inventory","cash"]',
  },
  cashier: { permissions: '["order.*","payments.*"]', scopes: '["order","cash"]' },
  waiter: { permissions: '["order.open","order.item_add","order.send"]', scopes: '["order"]' },
};
type Role = keyof typeof roles;

function signInAs(role: Role) {
  authMock.mockResolvedValue({
    user: { id: `${role}-id`, username: role, role, ...roles[role] },
    expires: "2099-01-01T00:00:00.000Z",
  });
}

function signOut() {
  authMock.mockResolvedValue(null);
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("permission evaluation", () => {
  it("grants module access through scopes or any permission on the module", () => {
    expect(hasModuleAccess(roles.admin, "settings")).toBe(true);
    expect(hasModuleAccess(roles.manager, "cash")).toBe(true);
    expect(hasModuleAccess(roles.cashier, "cash")).toBe(true);
    expect(hasModuleAccess(roles.waiter, "order")).toBe(true);
    expect(hasModuleAccess(roles.waiter, "cash")).toBe(false);
    expect(hasModuleAccess({ permissions: '["reports.view"]', scopes: "[]" }, "reports")).toBe(true);
  });

  it("grants write access only for wildcard or write-type actions", () => {
    expect(hasWriteAccess(roles.admin, "settings")).toBe(true);
    expect(hasWriteAccess(roles.manager, "settings")).toBe(true);
    expect(hasWriteAccess(roles.manager, "reports")).toBe(false);
    expect(hasWriteAccess(roles.cashier, "settings")).toBe(false);
    expect(hasWriteAccess({ permissions: '["settings:edit"]', scopes: "[]" }, "settings")).toBe(true);
  });

  it("treats malformed permission JSON as no permissions", () => {
    expect(hasModuleAccess({ permissions: "not json", scopes: "{" }, "order")).toBe(false);
    expect(hasWriteAccess({ permissions: '{"*":true}', scopes: "[]" }, "order")).toBe(false);
  });

  it("maps authorization errors to HTTP statuses", () => {
    expect(authErrorStatus(new AuthorizationError("Not authenticated"))).toBe(401);
    expect(authErrorStatus(new AuthorizationError("Forbidden: x"))).toBe(403);
    expect(authErrorStatus(new Error("boom"))).toBeNull();
  });
});

describe("require helpers", () => {
  it("reject anonymous callers", async () => {
    signOut();
    await expect(requireUser()).rejects.toBeInstanceOf(AuthorizationError);
    await expect(requireModule("order")).rejects.toThrow("Not authenticated");
  });

  it("return the session user when allowed", async () => {
    signInAs("cashier");
    await expect(requireModule("cash")).resolves.toMatchObject({ id: "cashier-id" });
  });

  it("reject callers without the module or write permission", async () => {
    signInAs("waiter");
    await expect(requireModule("cash")).rejects.toThrow("Forbidden");
    await expect(requireWrite("settings")).rejects.toThrow("Forbidden");
  });
});

describe("server actions enforce authorization at the boundary", () => {
  it("blocks anonymous calls before touching the database", async () => {
    signOut();
    await expect(getProducts()).rejects.toBeInstanceOf(AuthorizationError);
    await expect(checkoutOrder("order-1", [{ method: "CASH", amount: 10 }])).rejects.toBeInstanceOf(AuthorizationError);
    expect(db.product.findMany).not.toHaveBeenCalled();
    expect(db.payment.create).not.toHaveBeenCalled();
  });

  it("lets a waiter read the menu but not create users or close the cash register", async () => {
    signInAs("waiter");
    db.product.findMany.mockResolvedValue([]);
    await expect(getProducts()).resolves.toEqual([]);

    await expect(
      createUser({ username: "x", password: "secret", name: "X", roleId: "role-1" }),
    ).rejects.toThrow("Forbidden");
    await expect(closeCashRegister("register-1", { closingBalance: 0 })).rejects.toThrow("Forbidden");
    expect(db.user.create).not.toHaveBeenCalled();
    expect(db.cashRegister.update).not.toHaveBeenCalled();
  });

  it("restricts the user list to settings and never returns password hashes", async () => {
    signInAs("cashier");
    await expect(getUsers()).rejects.toThrow("Forbidden");

    signInAs("manager");
    db.user.findMany.mockResolvedValue([]);
    await getUsers();
    expect(db.user.findMany).toHaveBeenCalledWith(expect.objectContaining({ omit: { password: true } }));
  });

  it("records the signed-in user on cash operations instead of a client-supplied id", async () => {
    signInAs("cashier");
    db.cashRegister.create.mockResolvedValue({ id: "register-1" });
    await openCashRegister({ openingBalance: 100 });
    expect(db.cashRegister.create).toHaveBeenCalledWith({
      data: { openingBalance: 100, userId: "cashier-id", shiftId: undefined, status: "OPEN" },
    });

    await createCashFlow({ type: "EXPENSE", categoryId: "cat-1", amount: 5 });
    expect(db.cashFlow.create).toHaveBeenCalledWith({
      data: { type: "EXPENSE", categoryId: "cat-1", amount: 5, userId: "cashier-id" },
    });

    db.cashRegister.findUnique.mockResolvedValue({ id: "register-1", status: "OPEN", openingBalance: 100, transactions: [] });
    db.payment.aggregate.mockResolvedValue({ _sum: { amount: null } });
    await closeCashRegister("register-1", { closingBalance: 100 });
    expect(db.cashRegister.update).toHaveBeenCalledWith({
      where: { id: "register-1" },
      data: expect.objectContaining({ closedBy: "cashier-id", status: "CLOSED" }),
    });
  });
});
