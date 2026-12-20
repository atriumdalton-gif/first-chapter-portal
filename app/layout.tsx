import "./globals.css";
import Link from "next/link";
import { brand } from "@/lib/brand";
import { currentUser } from "@/lib/auth";
import { logoutAction } from "./actions";

export const metadata = { title: `${brand.name} · Parent Portal`, description: brand.tagline };

const NAV = {
  parent: [["/parent", "Home"], ["/parent/book", "Book"], ["/parent/kids", "My kids"], ["/parent/billing", "Billing"], ["/parent/settings", "Settings"]],
  tutor: [["/tutor", "My sessions"]],
  admin: [["/admin", "Dashboard"], ["/admin/schedule", "Schedule"], ["/admin/classes", "Classes"], ["/admin/families", "Families"], ["/admin/staff", "Tutors"], ["/admin/billing", "Billing"], ["/admin/outbox", "Messages"], ["/tutor", "Tutor view"]],
} as const;

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const user = await currentUser();
  return (
    <html lang="en">
      <body>
        <header className="top">
          <div className="in">
            <Link href="/" className="logo"><i />{brand.name}</Link>
            <nav>{user && NAV[user.role].map(([href, label]) => <Link key={href} href={href}>{label}</Link>)}</nav>
            {user && (
              <div className="who">
                <span>{user.name} · {user.role}</span>
                <form action={logoutAction}><button className="small ghost" style={{ color: "var(--paper)", borderColor: "#ffffff44" }}>Log out</button></form>
              </div>
            )}
          </div>
        </header>
        {process.env.DEMO_MODE && (
          <div style={{ background: "var(--gold)", color: "var(--ink)", textAlign: "center", fontSize: ".85rem", padding: ".4rem 1rem" }}>
            Demo version: no real payments or messages, and the sample data resets when the server restarts.
          </div>)}
        <main>{children}</main>
      </body>
    </html>
  );
}
