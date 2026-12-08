import type { Metadata } from "next";
import { NotFoundView } from "@/components/notfound/NotFoundView";

export const metadata: Metadata = { title: "Not found – NAVWatch" };

/** 404 (spec 8.2): centred on paper. */
export default function NotFound() {
  return (
    <main id="main" className="bg-paper">
      <NotFoundView />
    </main>
  );
}
