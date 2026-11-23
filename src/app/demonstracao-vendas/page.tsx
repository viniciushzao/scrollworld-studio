import React from "react";
import type { Metadata } from "next";
import { CommercialTransitionBridge } from "@/components/landing/CommercialTransitionBridge";
import { CommercialScrubStage } from "@/components/landing/CommercialScrubStage";
import { EmbedSdkShowcase } from "@/components/landing/EmbedSdkShowcase";

export const metadata: Metadata = {
  title: "Demonstração Comercial B2B • OrbitFlow Studio",
  description:
    "Experiência cinematográfica em 4 cenas a 60 FPS com vídeos transcodificados em GOP 8. Retenção superior a 340% para e-commerce e produtos complexos.",
  openGraph: {
    title: "Demonstração Comercial B2B • OrbitFlow Studio",
    description:
      "Descubra como o OrbitFlow Studio transforma a rolagem de páginas em uma apresentação de produtos fotorrealista e interativa.",
    images: [
      {
        url: "/generated/commercial/stills/still_scene_0a7cf8id5_0.png",
        width: 1920,
        height: 1080,
        alt: "OrbitFlow Studio B2B Commercial Showcase",
      },
    ],
  },
};

export default function CommercialShowcasePage() {
  return (
    <div className="flex flex-col min-h-screen bg-background text-foreground">
      <CommercialTransitionBridge />
      <CommercialScrubStage />
      <EmbedSdkShowcase />
    </div>
  );
}
