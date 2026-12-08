"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut, useSession } from "next-auth/react";
import { LogOut } from "lucide-react";
import { useState } from "react";
import { useI18n } from "@/i18n/context";
import { useDeviceInfo } from "@/components/shared/device-provider";
import { MobileBottomNav } from "@/components/shared/mobile-bottom-nav";
import { usePermission } from "@/hooks/use-permission";

type NavItem = { href: string; label: string; module?: string; visible: boolean };

function DesktopHeader({ navItems, pathname, userName }: {
  navItems: NavItem[];
  pathname: string;
  userName?: string | null;
}) {
  return (
    <header className="h-12 flex items-center justify-between px-4 shrink-0 bg-white border-b border-[#e5e7eb]">
      <div className="flex items-center gap-4">
        <Link href="/dashboard" className="flex items-center gap-2 shrink-0">
          <div className="w-7 h-7 rounded-lg flex items-center justify-center overflow-hidden">
            <Image src="/logo.png" alt="Logo" width={28} height={28} className="object-cover" />
          </div>
          <span className="font-bold text-sm text-gray-900">POS F&B</span>
        </Link>
        <nav className="flex items-center gap-1">
          {navItems.map(item => {
            const active = pathname === item.href || pathname.startsWith(item.href + "/");
            return (
              <Link key={item.href} href={item.href}
                aria-disabled={!item.visible}
                className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                  !item.visible ? "opacity-30 pointer-events-none" : ""
                } ${
                  active ? "bg-amber-50 text-amber-700" : "text-gray-500 hover:text-gray-700 hover:bg-gray-50"
                }`}>
                {item.label}
              </Link>
            );
          })}
        </nav>
      </div>
      <div className="flex items-center gap-3">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-full bg-amber-500 flex items-center justify-center text-white text-xs font-bold">
            {userName?.[0] || "U"}
          </div>
          <span className="text-sm text-gray-700">{userName}</span>
        </div>
        <button onClick={() => signOut({ callbackUrl: "/login" })} className="p-1.5 rounded-lg text-gray-400 hover:text-red-500 hover:bg-red-50 transition-colors">
          <LogOut className="h-4 w-4" />
        </button>
      </div>
    </header>
  );
}

function CompactHeader({ userName, logoutLabel }: { userName?: string | null; logoutLabel: string }) {
  const [userMenuOpen, setUserMenuOpen] = useState(false);

  return (
    <header className="h-11 flex items-center justify-between px-3 shrink-0 bg-white border-b border-[#e5e7eb]">
      <Link href="/dashboard" className="flex items-center gap-2 shrink-0">
        <div className="w-7 h-7 rounded-lg flex items-center justify-center overflow-hidden">
          <Image src="/logo.png" alt="Logo" width={28} height={28} className="object-cover" />
        </div>
        <span className="font-bold text-sm text-gray-900">POS F&B</span>
      </Link>
      <div className="flex items-center gap-2">
        <div className="relative">
          <button
            onClick={() => setUserMenuOpen(open => !open)}
            className="w-7 h-7 rounded-full bg-amber-500 flex items-center justify-center text-white text-xs font-bold touch-manipulation"
          >
            {userName?.[0] || "U"}
          </button>
          {userMenuOpen && (
            <>
              <div className="fixed inset-0 z-10" onClick={() => setUserMenuOpen(false)} />
              <div className="absolute right-0 top-full mt-1 z-20 bg-white rounded-xl shadow-lg border border-gray-200 min-w-[160px] py-1">
                <div className="px-4 py-2 text-sm font-medium text-gray-700 border-b border-gray-100">
                  {userName}
                </div>
                <button
                  onClick={() => { setUserMenuOpen(false); signOut({ callbackUrl: "/login" }); }}
                  className="w-full flex items-center gap-2 px-4 py-2.5 text-sm text-red-500 hover:bg-red-50 transition-colors"
                >
                  <LogOut className="h-4 w-4" />
                  {logoutLabel}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </header>
  );
}

export function PosLayoutClient({ children, enabledModuleNames }: { children: React.ReactNode; enabledModuleNames: string[] }) {
  const enabledModules = new Set(enabledModuleNames);
  const pathname = usePathname();
  const { data: session } = useSession();
  const { t } = useI18n();
  const { isMobile, isTablet, isDesktop } = useDeviceInfo();
  const { canAccessModule } = usePermission();

  const allNavItems: { href: string; label: string; module?: string }[] = [
    { href: "/dashboard", label: t.nav.dashboard, module: "dashboard" },
    { href: "/order", label: t.nav.sales, module: "order" },
    { href: "/inventory", label: t.nav.inventory, module: "inventory" },
    { href: "/cash", label: t.nav.cash, module: "cash" },
    { href: "/reports", label: t.nav.reports, module: "reports" },
    { href: "/settings", label: t.nav.settings, module: "settings" },
  ];

  const navItems = allNavItems.map(item => ({
    ...item,
    visible: (!item.module || enabledModules.has(item.module)) && (!item.module || canAccessModule(item.module)),
  }));
  const isCompact = isMobile || isTablet;

  return (
    <div className="flex flex-col h-screen overflow-hidden bg-[#f9fafb]">
      {isDesktop ? (
        <DesktopHeader navItems={navItems} pathname={pathname} userName={session?.user?.name} />
      ) : (
        <CompactHeader key={pathname} userName={session?.user?.name} logoutLabel={t.nav.logout} />
      )}
      <div className={`flex-1 overflow-hidden ${isCompact ? "pb-14" : ""}`}>
        {children}
      </div>
      {isCompact && <MobileBottomNav enabledModules={enabledModules} />}
    </div>
  );
}
