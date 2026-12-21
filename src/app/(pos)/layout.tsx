import { unstable_cache } from "next/cache";
import { db } from "@/lib/db";
import { PosLayoutClient } from "./pos-layout-client";

// Cache system modules for 5 minutes — they rarely change.
// Reads the DB directly: a cache scope cannot read the request session, so the
// session-checked getSystemModules() server action cannot run in here. This
// layout is already behind the auth middleware and only reads module on/off flags.
const getCachedModules = unstable_cache(
  async (): Promise<string[]> => {
    const modules = await db.systemModule.findMany({ where: { enabled: true }, select: { name: true } });
    return modules.map(m => m.name);
  },
  ["system-modules"],
  { revalidate: 300, tags: ["system-modules"] }
);

export default async function PosLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const moduleNames = await getCachedModules();
  return <PosLayoutClient enabledModuleNames={moduleNames}>{children}</PosLayoutClient>;
}
