import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Providers } from "@/components/app/Providers";
import { AppShell } from "@/components/app/AppShell";

export const metadata: Metadata = { title: "Your five funds – NAVWatch" };

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <Providers>
        <AppShell>{children}</AppShell>
      </Providers>
    </>
  );
}
