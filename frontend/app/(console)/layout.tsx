"use client";
import { AuthProvider } from "@/lib/auth";
import { FlashProvider } from "@/components/Flash";
import Shell from "@/components/Shell";

export default function ConsoleLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthProvider>
      <FlashProvider>
        <Shell>{children}</Shell>
      </FlashProvider>
    </AuthProvider>
  );
}
