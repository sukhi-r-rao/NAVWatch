import { notFound } from "next/navigation";
import { Gallery } from "./Gallery";

export const metadata = { title: "Components – NAVWatch (dev)", robots: { index: false } };

/** Component gallery (frontend spec 15.2 step 2). Development only: 404 in production builds. */
export default function ComponentsPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return <Gallery />;
}
