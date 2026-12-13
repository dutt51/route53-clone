"use client";
import { createContext, useContext, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api, TOKEN_KEY } from "./api";

interface AuthCtx {
  username: string;
  logout: () => Promise<void>;
}
const Ctx = createContext<AuthCtx>({ username: "", logout: async () => {} });
export const useAuth = () => useContext(Ctx);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [username, setUsername] = useState<string | null>(null);

  useEffect(() => {
    if (!localStorage.getItem(TOKEN_KEY)) {
      router.replace("/login");
      return;
    }
    api<{ username: string }>("/api/auth/me")
      .then((u) => setUsername(u.username))
      .catch(() => router.replace("/login"));
  }, [router]);

  const logout = async () => {
    try {
      await api("/api/auth/logout", { method: "POST" });
    } catch {}
    localStorage.removeItem(TOKEN_KEY);
    router.replace("/login");
  };

  if (username === null) return null;
  return <Ctx.Provider value={{ username, logout }}>{children}</Ctx.Provider>;
}
