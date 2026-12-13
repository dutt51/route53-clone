"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { useAuth } from "@/lib/auth";

const NAV: { heading?: string; label: string; href: string }[] = [
  { label: "Dashboard", href: "/" },
  { label: "Hosted zones", href: "/hosted-zones" },
  { label: "Health checks", href: "/health-checks" },
  { heading: "Traffic flow", label: "Traffic policies", href: "/traffic-policies" },
  { heading: "Resolver", label: "Resolver", href: "/resolver" },
  { label: "Profiles", href: "/profiles" },
];

export default function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const { username, logout } = useAuth();
  const [menu, setMenu] = useState(false);
  const active = (href: string) => (href === "/" ? path === "/" : path.startsWith(href));

  return (
    <div className="shell">
      <header className="topbar">
        <Link href="/" className="logo">aws</Link>
        <span className="topbar-item">Services</span>
        <input className="top-search" placeholder="Search" readOnly />
        <div className="spacer" />
        <span className="topbar-item">Global ▾</span>
        <div className="user" onClick={() => setMenu(!menu)}>
          {username} ▾
          {menu && (
            <div className="user-menu">
              <button onClick={logout}>Sign out</button>
            </div>
          )}
        </div>
      </header>
      <div className="body">
        <nav className="sidebar">
          <div className="sidebar-title">Route 53</div>
          {NAV.map((n) => (
            <div key={n.href}>
              {n.heading && <div className="sidebar-heading">{n.heading}</div>}
              <Link href={n.href} className={`nav-link ${active(n.href) ? "active" : ""}`}>{n.label}</Link>
            </div>
          ))}
        </nav>
        <main className="content">{children}</main>
      </div>
    </div>
  );
}
