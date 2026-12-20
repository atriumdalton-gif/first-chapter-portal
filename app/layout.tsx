import "./globals.css";
import Link from "next/link";
import { brand } from "@/lib/brand";
import { currentUser } from "@/lib/auth";
import { logoutAction } from "./actions";
import { SideNav, TabBar } from "@/components/Nav";
import { Logo, Avatar } from "@/components/Ui";

export const metadata = { title: `${brand.name} · Parent Portal`, description: brand.tagline };
export const viewport = { width: "device-width", initialScale: 1, themeColor: "#0e1640" };

const ROLE = { parent: "Parent", tutor: "Teacher", admin: "Owner" } as const;

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const user = await currentUser();
  const demo = process.env.DEMO_MODE && <div className="demobar">Demo version: no real payments or messages, and the sample data resets when the server restarts.</div>;
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght,SOFT@9..144,500..800,50..100&family=Nunito+Sans:opsz,wght@6..12,400..800&display=swap" rel="stylesheet" />
      </head>
      <body>
        {!user ? <>{demo}{children}</> : (
          <div className="shell">
            <aside className="side">
              <Link href="/" aria-label={brand.name} style={{ textDecoration: "none" }}><Logo /></Link>
              <SideNav role={user.role} />
              <div className="who">
                <div className="me"><Avatar name={user.name} size="s" /><div><b>{user.name}</b><span>{ROLE[user.role]}</span></div></div>
                <form action={logoutAction}><button className="small">Log out</button></form>
              </div>
            </aside>
            <div>
              <header className="mtop">
                <Link href="/" aria-label={brand.name} style={{ textDecoration: "none" }}><Logo size={26} sub={false} /></Link>
                <form action={logoutAction}><button className="small">Log out</button></form>
              </header>
              {demo}
              <main className="view">{children}</main>
            </div>
          </div>
        )}
        {user && <TabBar role={user.role} />}
      </body>
    </html>
  );
}
