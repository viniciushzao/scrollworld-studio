import React from "react";
import type { Metadata } from "next";
import { CommercialTransitionBridge } from "@/components/landing/CommercialTransitionBridge";
import { CommercialScrubStage } from "@/components/landing/CommercialScrubStage";
import { EmbedSdkShowcase } from "@/components/landing/EmbedSdkShowcase";

import { buildCommercialMetadata } from "@/services/seo/localized-metadata";

export const metadata: Metadata = buildCommercialMetadata("en");

export default function CommercialShowcasePage() {
  return (
    <div className="flex flex-col min-h-screen bg-background text-foreground">
      <CommercialTransitionBridge asH1 />
      <CommercialScrubStage />
      <EmbedSdkShowcase />
    </div>
  );
}
