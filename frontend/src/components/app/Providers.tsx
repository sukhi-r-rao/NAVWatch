"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { SettingsProvider } from "@/lib/settings";
import { TooltipProvider } from "@/components/ui/Tooltip";

export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        // New NAVs land once a night: refetch when the tab regains focus and every 15 minutes while open.
        defaultOptions: { queries: { staleTime: 5 * 60_000, refetchOnWindowFocus: true, refetchInterval: 15 * 60_000 } },
      }),
  );
  return (
    <QueryClientProvider client={client}>
      <SettingsProvider>
        <TooltipProvider>{children}</TooltipProvider>
      </SettingsProvider>
    </QueryClientProvider>
  );
}
