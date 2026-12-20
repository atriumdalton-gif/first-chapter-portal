"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "./Icon";

type Item = readonly [string, string, IconName];
export const NAV: Record<string, readonly Item[]> = {
  parent: [["/parent", "Home", "home"], ["/parent/book", "Book", "cal"], ["/parent/kids", "My kids", "kids"], ["/parent/billing", "Billing", "card"], ["/parent/settings", "Settings", "users"]],
  tutor: [["/tutor", "Today's classes", "book"]],
  admin: [["/admin", "Today", "chart"], ["/admin/schedule", "Schedule", "cal"], ["/admin/classes", "Classes", "list"], ["/admin/families", "Families", "kids"], ["/admin/staff", "Teachers", "users"], ["/admin/billing", "Money", "card"], ["/admin/outbox", "Messages", "mail"], ["/tutor", "Attendance", "check"]],
};
// phone tab bar shows at most 5
const TABS: Record<string, readonly string[]> = {
  parent: ["/parent", "/parent/book", "/parent/kids", "/parent/billing", "/parent/settings"],
  tutor: ["/tutor"],
  admin: ["/admin", "/admin/schedule", "/tutor", "/admin/families", "/admin/billing"],
};

function useOn() {
  const path = usePathname();
  return (href: string, items: readonly Item[]) => {
    const best = items.filter(([h]) => path === h || path.startsWith(h + "/")).sort((a, b) => b[0].length - a[0].length)[0];
    return best?.[0] === href;
  };
}

export function SideNav({ role }: { role: string }) {
  const on = useOn();
  const items = NAV[role] ?? [];
  return (
    <nav className="snav">
      {items.map((it) => <Link key={it[0]} href={it[0]} className={on(it[0], items) ? "on" : ""}><Icon n={it[2]} />{it[1]}</Link>)}
    </nav>
  );
}

export function TabBar({ role }: { role: string }) {
  const on = useOn();
  const items = NAV[role] ?? [];
  const tabs = (TABS[role] ?? []).map((h) => items.find((i) => i[0] === h)!).filter(Boolean);
  if (tabs.length < 2) return null;
  return (
    <nav className="tabs" aria-label="Main">
      {tabs.map((it) => <Link key={it[0]} href={it[0]} className={on(it[0], items) ? "on" : ""}><Icon n={it[2]} />{it[1].replace("Today's classes", "Today")}</Link>)}
    </nav>
  );
}
