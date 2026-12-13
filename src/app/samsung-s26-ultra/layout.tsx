import type { Metadata } from "next";
import { buildS26Metadata } from "@/services/seo/localized-metadata";

export const metadata: Metadata = buildS26Metadata("en");

export default function SamsungS26UltraLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
