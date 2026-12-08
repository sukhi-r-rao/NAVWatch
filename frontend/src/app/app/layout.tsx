import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Providers } from "@/components/app/Providers";
import { AppShell } from "@/components/app/AppShell";
import { THEME_BOOT_SCRIPT } from "@/lib/settings";

export const metadata: Metadata = { title: "Your five funds – NAVWatch" };

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <>
      {/* Apply the saved Day / Night theme before first paint. */}
      <script dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} />
      <Providers>
        <AppShell>{children}</AppShell>
      </Providers>
    </>
  );
}
