"use client";

import React from "react";
import Link from "next/link";
import { useTranslation } from "@/lib/i18n/context";
import { localizedPath, type SeoUrlLocale } from "@/services/seo";

const ABOUT_COPY: Record<
  SeoUrlLocale,
  {
    badge: string;
    title: string;
    intro: string;
    whoTitle: string;
    whoBody: string;
    howTitle: string;
    howBody: string;
    whyTitle: string;
    whyBody: string;
    editorialTitle: string;
    editorialBody: string;
    locationLabel: string;
    locationValue: string;
    ctaShowcase: string;
    ctaComparison: string;
  }
> = {
  en: {
    badge: "About OrbitFlow Studio • E-E-A-T & Engineering Methodology",
    title: "Built by Engineers for Zero-Lag 60 FPS Web Storytelling",
    intro:
      "OrbitFlow Studio (Orbit Flow Space LTDA) builds frame-locked 60 FPS scroll-driven video experiences that replace heavy 40–80 MB WebGL scenes with 2.1 MB hardware-decoded GOP-8 streams.",
    whoTitle: "Who Creates and Reviews Our Work",
    whoBody:
      "OrbitFlow Studio is founded and led by Vinícius Proença (Principal Engineer, Orbit Flow Space LTDA). Every technical benchmark, Starter Kit, and comparison guide is reviewed by our engineering team before publication.",
    howTitle: "How We Measure Performance",
    howBody:
      "We test every experience directly on real desktop and mobile hardware using Chrome DevTools, Lighthouse, and FFmpeg frame-timing telemetry: 2.1 MB GOP-8 MP4 payloads, < 16ms GPU seek latency, and 0.00 Cumulative Layout Shift.",
    whyTitle: "Why OrbitFlow Exists",
    whyBody:
      "E-commerce teams and SaaS founders often abandon interactive 3D showcases because Three.js and Spline bundles stall mobile browsers. Our goal is to make cinema-grade product exploration accessible in minutes.",
    editorialTitle: "Editorial Policy & Responsible AI Use",
    editorialBody:
      "When we use AI tools to draft translations or structure technical documentation, a human engineer verifies all benchmarks, pricing ($1.91 per transition, $2.00 welcome credits), and code snippets against the live codebase.",
    locationLabel: "Headquarters & Coverage:",
    locationValue: "Orbit Flow Space LTDA • Brazil (Global Operation — Serving US, LATAM & EU)",
    ctaShowcase: "Inspect Live Galaxy S26 Ultra Case Study",
    ctaComparison: "Read Three.js Technical Comparison",
  },
  "pt-BR": {
    badge: "Sobre o OrbitFlow Studio • E-E-A-T e Metodologia de Engenharia",
    title: "Construído por Engenheiros para Narrativas Web a 60 FPS Sem Travamentos",
    intro:
      "O OrbitFlow Studio (Orbit Flow Space LTDA) cria experiências de vídeo controlado por scroll a 60 FPS que substituem cenas WebGL pesadas de 40–80 MB por streams GOP-8 de 2.1 MB decodificados em hardware.",
    whoTitle: "Quem Cria e Revisa Nosso Conteúdo",
    whoBody:
      "O OrbitFlow Studio é fundado e liderado por Vinícius Proença (Engenheiro Principal, Orbit Flow Space LTDA). Cada benchmark técnico, Starter Kit e guia comparativo passa por revisão humana da nossa equipe de engenharia antes da publicação.",
    howTitle: "Como Medimos o Desempenho na Prática",
    howBody:
      "Testamos cada experiência diretamente em dispositivos desktop e móveis reais com Chrome DevTools, Lighthouse e telemetria FFmpeg: payloads GOP-8 MP4 de 2.1 MB, latência de seek em GPU abaixo de 16ms e CLS = 0.00.",
    whyTitle: "Por Que o OrbitFlow Existe",
    whyBody:
      "Times de e-commerce e SaaS frequentemente desistem de vitrines 3D interativas porque pacotes Three.js e Spline travam em celulares. Nosso objetivo é entregar exploração fotorrealista de produtos em minutos.",
    editorialTitle: "Política Editorial e Uso Responsável de IA",
    editorialBody:
      "Quando utilizamos IA como apoio para traduções ou estruturação técnica, um engenheiro humano verifica todos os benchmarks, preços ($1.91 por transição, $2.00 em créditos iniciais) e códigos no repositório real.",
    locationLabel: "Sede e Atuação:",
    locationValue: "Orbit Flow Space LTDA • Brasil (Operação Global — Atendimento EUA, LATAM e Europa)",
    ctaShowcase: "Ver Estudo de Caso Galaxy S26 Ultra",
    ctaComparison: "Ler Comparativo Técnico vs Three.js",
  },
  es: {
    badge: "Sobre OrbitFlow Studio • E-E-A-T y Metodología de Ingeniería",
    title: "Creado por Ingenieros para Narrativas Web a 60 FPS Sin Retrasos",
    intro:
      "OrbitFlow Studio (Orbit Flow Space LTDA) crea experiencias de video controlado por scroll a 60 FPS que reemplazan escenas WebGL pesadas de 40–80 MB por flujos GOP-8 de 2.1 MB decodificados por hardware.",
    whoTitle: "Quién Crea y Revisa Nuestro Contenido",
    whoBody:
      "OrbitFlow Studio está fundado y dirigido por Vinícius Proença (Ingeniero Principal, Orbit Flow Space LTDA). Cada benchmark técnico, Starter Kit y guía comparativa recibe revisión humana de nuestro equipo antes de publicarse.",
    howTitle: "Cómo Medimos el Rendimiento Real",
    howBody:
      "Probamos cada experiencia en hardware real de escritorio y móvil con Chrome DevTools, Lighthouse y telemetría FFmpeg: archivos GOP-8 MP4 de 2.1 MB, latencia de seek por GPU menor a 16ms y CLS = 0.00.",
    whyTitle: "Por Qué Existe OrbitFlow",
    whyBody:
      "Los equipos de e-commerce y SaaS suelen abandonar vitrinas 3D porque Three.js y Spline ralentizan los teléfonos móviles. Nuestro objetivo es ofrecer exploración fotorrealista de productos en minutos.",
    editorialTitle: "Política Editorial y Uso Responsable de IA",
    editorialBody:
      "Cuando usamos IA como apoyo para traducciones o documentación técnica, un ingeniero humano verifica todos los benchmarks, precios ($1.91 por transición, $2.00 en créditos iniciales) y códigos contra el proyecto real.",
    locationLabel: "Sede y Cobertura:",
    locationValue: "Orbit Flow Space LTDA • Brasil (Operación Global — EE. UU., LATAM y Europa)",
    ctaShowcase: "Ver Caso en Vivo Galaxy S26 Ultra",
    ctaComparison: "Leer Comparativa Técnica vs Three.js",
  },
};

export function AboutContent() {
  const { locale } = useTranslation();
  const resolvedLocale: SeoUrlLocale =
    locale === "pt-BR" || locale === "es" ? locale : "en";
  const c = ABOUT_COPY[resolvedLocale];

  return (
    <main className="min-h-screen bg-background text-foreground py-16 px-4 sm:px-6 lg:px-8">
      <article className="mx-auto max-w-4xl space-y-10">
        <header className="space-y-4">
          <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-mono border border-black/10 dark:border-white/15 bg-black/[0.03] dark:bg-white/[0.05] text-[#0077b6] dark:text-[#00f3ff]">
            {c.badge}
          </span>
          <h1 className="text-3xl sm:text-5xl font-bold tracking-tight">
            {c.title}
          </h1>
          <p className="text-base sm:text-lg text-[#6e6e73] dark:text-[#a1a1aa] leading-relaxed">
            {c.intro}
          </p>
        </header>

        <section className="grid gap-6 sm:grid-cols-2">
          <div className="p-6 rounded-2xl border border-black/10 dark:border-white/10 bg-black/[0.02] dark:bg-white/[0.03] space-y-2">
            <h2 className="text-lg font-semibold">{c.whoTitle}</h2>
            <p className="text-sm text-[#6e6e73] dark:text-[#a1a1aa] leading-relaxed">
              {c.whoBody}
            </p>
          </div>
          <div className="p-6 rounded-2xl border border-black/10 dark:border-white/10 bg-black/[0.02] dark:bg-white/[0.03] space-y-2">
            <h2 className="text-lg font-semibold">{c.howTitle}</h2>
            <p className="text-sm text-[#6e6e73] dark:text-[#a1a1aa] leading-relaxed">
              {c.howBody}
            </p>
          </div>
          <div className="p-6 rounded-2xl border border-black/10 dark:border-white/10 bg-black/[0.02] dark:bg-white/[0.03] space-y-2">
            <h2 className="text-lg font-semibold">{c.whyTitle}</h2>
            <p className="text-sm text-[#6e6e73] dark:text-[#a1a1aa] leading-relaxed">
              {c.whyBody}
            </p>
          </div>
          <div className="p-6 rounded-2xl border border-black/10 dark:border-white/10 bg-black/[0.02] dark:bg-white/[0.03] space-y-2">
            <h2 className="text-lg font-semibold">{c.editorialTitle}</h2>
            <p className="text-sm text-[#6e6e73] dark:text-[#a1a1aa] leading-relaxed">
              {c.editorialBody}
            </p>
          </div>
        </section>

        <section className="p-6 rounded-2xl border border-black/10 dark:border-white/10 bg-black/[0.02] dark:bg-white/[0.03] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-mono uppercase tracking-wider text-[#6e6e73] dark:text-[#86868b]">
              {c.locationLabel}
            </p>
            <p className="text-sm font-medium">{c.locationValue}</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link
              href={localizedPath("/samsung-s26-ultra", resolvedLocale)}
              className="apple-button-primary h-10 px-4 text-xs inline-flex items-center justify-center"
            >
              {c.ctaShowcase}
            </Link>
            <Link
              href={localizedPath("/alternatives/threejs", resolvedLocale)}
              className="apple-button-secondary h-10 px-4 text-xs inline-flex items-center justify-center"
            >
              {c.ctaComparison}
            </Link>
          </div>
        </section>
      </article>
    </main>
  );
}
