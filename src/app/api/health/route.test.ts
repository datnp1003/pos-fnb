import { describe, expect, it } from "vitest";

import { prismaMock } from "@/test/prisma-mock";
import { GET } from "./route";

describe("GET /api/health", () => {
  it("returns 200 when the database answers", async () => {
    prismaMock.$queryRaw.mockResolvedValue([{ "?column?": 1 }]);

    const res = await GET();

    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ status: "ok" });
  });

  it("returns 503 when the database is unreachable", async () => {
    prismaMock.$queryRaw.mockRejectedValue(new Error("ECONNREFUSED"));

    const res = await GET();

    expect(res.status).toBe(503);
    await expect(res.json()).resolves.toEqual({ status: "unavailable" });
  });
});
