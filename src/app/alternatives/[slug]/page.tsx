import type { Metadata } from "next";
import { notFound } from "next/navigation";
import {
  ALTERNATIVE_SLUGS,
  getProgrammaticPage,
} from "@/lib/seo/programmatic-pages";
import { buildProgrammaticMetadata } from "@/services/seo";
import { ProgrammaticLandingTemplate } from "@/components/seo/ProgrammaticLandingTemplate";

export const dynamicParams = false;

export function generateStaticParams() {
  return ALTERNATIVE_SLUGS.map((slug) => ({ slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const data = getProgrammaticPage("alternatives", slug);
  return data ? buildProgrammaticMetadata(data) : {};
}

export default async function AlternativePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const data = getProgrammaticPage("alternatives", slug);
  if (!data) notFound();

  return <ProgrammaticLandingTemplate data={data} />;
}
