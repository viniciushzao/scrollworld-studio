import type { Metadata } from "next";
import {
  SITE_URL,
  SITE_NAME,
  SITE_HANDLE,
  SITE_TITLE_DEFAULT,
  OG_IMAGE_PATH,
  OG_IMAGE_WIDTH,
  OG_IMAGE_HEIGHT,
  AUTHOR_NAME,
} from "@/constants/seo";
import { buildLocalizedAlternates, type SeoUrlLocale } from "./index";

export function resolveSeoUrlLocale(param: string): SeoUrlLocale | null {
  if (param === "pt") return "pt-BR";
  if (param === "es") return "es";
  return null;
}

const HOME_COPY: Record<
  SeoUrlLocale,
  { title: string; description: string; ogLocale: string }
> = {
  en: {
    title: SITE_TITLE_DEFAULT,
    description:
      "Orbit Flow Space generates continuous frame-locked 60 FPS interactive video worlds with generative AI, zero buffering, and instant scroll-driven playback.",
    ogLocale: "en_US",
  },
  "pt-BR": {
    title: "Orbit Flow Space — Mundos Interativos a 60 FPS Controlados por Scroll",
    description:
      "O Orbit Flow Space gera mundos de vídeo interativos a 60 FPS com IA generativa, zero buffering e playback instantâneo controlado por scroll.",
    ogLocale: "pt_BR",
  },
  es: {
    title: "Orbit Flow Space — Mundos Interactivos a 60 FPS Controlados por Scroll",
    description:
      "Orbit Flow Space genera mundos de video interactivos a 60 FPS con IA generativa, cero buffering y reproducción instantánea controlada por scroll.",
    ogLocale: "es_ES",
  },
};

export function buildHomeMetadata(locale: SeoUrlLocale): Metadata {
  const copy = HOME_COPY[locale];
  const alternates = buildLocalizedAlternates("/", locale);
  const url = String(alternates.canonical);
  return {
    title: copy.title,
    description: copy.description,
    authors: [{ name: AUTHOR_NAME, url: SITE_URL }],
    alternates,
    openGraph: {
      type: "website",
      locale: copy.ogLocale,
      alternateLocale: ["en_US", "pt_BR", "es_ES"].filter((l) => l !== copy.ogLocale),
      url,
      siteName: SITE_NAME,
      title: copy.title,
      description: copy.description,
      images: [
        {
          url: OG_IMAGE_PATH,
          width: OG_IMAGE_WIDTH,
          height: OG_IMAGE_HEIGHT,
          alt: "Orbit Flow Space - Galaxy S26 Ultra 60 FPS Showcase",
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      site: SITE_HANDLE,
      creator: SITE_HANDLE,
      title: copy.title,
      description: copy.description,
      images: [OG_IMAGE_PATH],
    },
  };
}

const S26_COPY: Record<
  SeoUrlLocale,
  { title: string; description: string; ogLocale: string }
> = {
  en: {
    title: "Galaxy S26 Ultra 60 FPS Interactive Case Study | Orbit Flow Space",
    description:
      "Explore the Galaxy S26 Ultra at native 60 FPS with frame-locked scroll scrubbing, GOP 8 transcoding (2.1 MB), and zero WebGL overhead.",
    ogLocale: "en_US",
  },
  "pt-BR": {
    title: "Estudo de Caso Galaxy S26 Ultra 60 FPS | Orbit Flow Space",
    description:
      "Explore o Galaxy S26 Ultra a 60 FPS nativos com scroll scrubbing quadro a quadro, transcodificação GOP 8 (2.1 MB) e zero peso WebGL.",
    ogLocale: "pt_BR",
  },
  es: {
    title: "Caso de Estudio Galaxy S26 Ultra 60 FPS | Orbit Flow Space",
    description:
      "Explora el Galaxy S26 Ultra a 60 FPS nativos con scroll scrubbing cuadro a cuadro, transcodificación GOP 8 (2.1 MB) y cero peso WebGL.",
    ogLocale: "es_ES",
  },
};

export function buildS26Metadata(locale: SeoUrlLocale): Metadata {
  const copy = S26_COPY[locale];
  const alternates = buildLocalizedAlternates("/samsung-s26-ultra", locale);
  const url = String(alternates.canonical);
  return {
    title: copy.title,
    description: copy.description,
    alternates,
    openGraph: {
      type: "article",
      locale: copy.ogLocale,
      alternateLocale: ["en_US", "pt_BR", "es_ES"].filter((l) => l !== copy.ogLocale),
      url,
      siteName: SITE_NAME,
      title: copy.title,
      description: copy.description,
      images: [
        {
          url: OG_IMAGE_PATH,
          width: OG_IMAGE_WIDTH,
          height: OG_IMAGE_HEIGHT,
          alt: copy.title,
        },
      ],
    },
  };
}

const COMMERCIAL_COPY: Record<
  SeoUrlLocale,
  { title: string; description: string; ogLocale: string }
> = {
  en: {
    title: "B2B Commercial Showcase • Orbit Flow Space",
    description:
      "Cinematic 4-scene 60 FPS experience transcoded in GOP 8. Over 340% higher retention for e-commerce and complex products.",
    ogLocale: "en_US",
  },
  "pt-BR": {
    title: "Demonstração Comercial B2B • Orbit Flow Space",
    description:
      "Experiência cinematográfica em 4 cenas a 60 FPS com vídeos transcodificados em GOP 8. Retenção superior a 340% para e-commerce e produtos complexos.",
    ogLocale: "pt_BR",
  },
  es: {
    title: "Vitrina Comercial B2B • Orbit Flow Space",
    description:
      "Experiencia cinematográfica en 4 escenas a 60 FPS con videos transcodificados en GOP 8. Retención superior al 340% para e-commerce y productos complejos.",
    ogLocale: "es_ES",
  },
};

export function buildCommercialMetadata(locale: SeoUrlLocale): Metadata {
  const copy = COMMERCIAL_COPY[locale];
  const alternates = buildLocalizedAlternates("/demonstracao-vendas", locale);
  const url = String(alternates.canonical);
  return {
    title: copy.title,
    description: copy.description,
    alternates,
    openGraph: {
      title: copy.title,
      description: copy.description,
      locale: copy.ogLocale,
      url,
      images: [
        {
          url: "/generated/commercial/stills/still_scene_0a7cf8id5_0.png",
          width: 1920,
          height: 1080,
          alt: "Orbit Flow Space B2B Commercial Showcase",
        },
      ],
    },
  };
}

const ABOUT_COPY: Record<
  SeoUrlLocale,
  { title: string; description: string; ogLocale: string }
> = {
  en: {
    title: "About OrbitFlow Studio • Engineering & Editorial Methodology",
    description:
      "Learn who builds OrbitFlow Studio (Vinícius Proença, Orbit Flow Space LTDA), how we benchmark 60 FPS GOP-8 video, and our human editorial review policy.",
    ogLocale: "en_US",
  },
  "pt-BR": {
    title: "Sobre o OrbitFlow Studio • Engenharia e Metodologia Editorial",
    description:
      "Conheça quem cria o OrbitFlow Studio (Vinícius Proença, Orbit Flow Space LTDA), como medimos vídeo GOP-8 a 60 FPS e nossa revisão editorial humana.",
    ogLocale: "pt_BR",
  },
  es: {
    title: "Sobre OrbitFlow Studio • Ingeniería y Metodología Editorial",
    description:
      "Conoce quién crea OrbitFlow Studio (Vinícius Proença, Orbit Flow Space LTDA), cómo medimos video GOP-8 a 60 FPS y nuestra revisión editorial humana.",
    ogLocale: "es_ES",
  },
};

export function buildAboutMetadata(locale: SeoUrlLocale): Metadata {
  const copy = ABOUT_COPY[locale];
  const alternates = buildLocalizedAlternates("/about", locale);
  const url = String(alternates.canonical);
  return {
    title: copy.title,
    description: copy.description,
    alternates,
    openGraph: {
      type: "website",
      locale: copy.ogLocale,
      alternateLocale: ["en_US", "pt_BR", "es_ES"].filter((l) => l !== copy.ogLocale),
      url,
      siteName: SITE_NAME,
      title: copy.title,
      description: copy.description,
      images: [
        {
          url: OG_IMAGE_PATH,
          width: OG_IMAGE_WIDTH,
          height: OG_IMAGE_HEIGHT,
          alt: copy.title,
        },
      ],
    },
  };
}
