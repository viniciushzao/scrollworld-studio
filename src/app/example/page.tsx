import type { Metadata } from "next";
import { notFound } from "next/navigation";

export const metadata: Metadata = {
  title: "Page Disabled | Orbit Flow Space",
  description: "This legacy example route is disabled. Explore the official showcase on the home page.",
  robots: {
    index: false,
    follow: false,
  },
};

/**
 * Intentionally disabled `/example` route.
 * The official showcase and complete Starter Kit live at `/` and `/samsung-s26-ultra`.
 */
export default function DisabledExampleShowcasePage(): never {
  notFound();
}
