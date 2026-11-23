import fs from "node:fs";
import path from "node:path";
import { buildZipArchive, ZipEntryInput } from "../src/lib/export/zip-builder";
import {
  buildReactNextComponent,
  buildShopifyWebflowSnippet,
  buildStandaloneHtmlDocument,
  buildWebComponentSnippet,
  STARTER_KIT_ZIP_FILENAME,
} from "../src/lib/showcase/s26-code-snippets";

const ROOT = process.cwd();
const OUTPUT_DIR = path.join(ROOT, "public", "downloads");
const OUTPUT_ZIP = path.join(OUTPUT_DIR, STARTER_KIT_ZIP_FILENAME);

const README_MD = `# ScrollWorld Starter Kit — Galaxy S26 Ultra (60 FPS)

Este pacote contém todos os arquivos de mídia, engine de scrubbing e exemplos funcionais para replicar a apresentação de scroll do **Galaxy S26 Ultra**.

## Estrutura de Pastas

\`\`\`text
scrollworld-galaxy-s26-starter-kit/
├── README.md
├── AI_AGENT_GUIDE.md
├── 01-media/
│   ├── samsung_s26_desktop_gop8.mp4   (1.80 MB, H.264, has_b_frames=0, GOP 4)
│   ├── samsung_s26_mobile_gop4.mp4    (0.80 MB, 9:16 mobile, has_b_frames=0)
│   └── samsung_s26_scene1_start.png   (Poster first-paint sem CLS)
├── 02-engine/
│   ├── scroll-world.js                (Web Component <scroll-world> standalone)
│   ├── frame-interpolator.ts          (smoothDamp criticamente amortecido)
│   ├── landing-preload.ts             (Cache Blob em RAM + warmUpVideoDecoder)
│   ├── scrub-seek-controller.ts       (Maquina de estados Safari/iOS WebKit)
│   └── use-scroll-scrub-video.ts      (Hook React 19 / Next.js 15 completo)
└── 03-examples/
    ├── html-standalone/
    │   └── index.html                 (HTML único com Blob preload + smoothDamp)
    ├── web-component/
    │   └── index.html                 (Tag <scroll-world> com fallback local)
    ├── react-nextjs/
    │   └── GalaxyS26ScrollShowcase.tsx
    └── shopify-webflow/
        └── embed.html
\`\`\`

## Como Testar Localmente (HTML / Web Component)

O navegador bloqueia \`fetch()\` de Blob na URL \`file://\` por segurança CORS. Sirva a raiz extraída via HTTP local:

\`\`\`bash
# Opcao 1 (Node.js)
npx serve .

# Opcao 2 (Python)
python -m http.server 8080
\`\`\`

Depois acesse no navegador:

- HTML Standalone: \`http://localhost:8080/03-examples/html-standalone/\`
- Web Component: \`http://localhost:8080/03-examples/web-component/\`

## Como Integrar em React / Next.js

1. Copie a pasta \`01-media/*\` para \`public/media/\` no seu projeto.
2. Copie \`02-engine/*.ts\` (\`frame-interpolator.ts\`, \`landing-preload.ts\`, \`scrub-seek-controller.ts\` e \`use-scroll-scrub-video.ts\`) para \`src/lib/engine/\`.
3. Copie \`03-examples/react-nextjs/GalaxyS26ScrollShowcase.tsx\` para \`src/components/\` e importe na sua página.

## Padrão de Vídeo para Novos Mundos (FFmpeg)

Sempre codifique vídeos de scrub sem B-frames e com keyframes frequentes:

\`\`\`bash
ffmpeg -i input.mp4 -c:v libx264 -bf 0 -g 4 -keyint_min 4 -pix_fmt yuv420p -movflags +faststart -an output.mp4
\`\`\`
`;

const AI_AGENT_GUIDE_MD = `# AI AGENT INTEGRATION GUIDE (ScrollWorld Galaxy S26 Starter Kit)

> Leia este arquivo inteiro antes de modificar qualquer arquivo no repositório do usuário.

## Objetivo

Integrar um palco de vídeo controlado por rolagem (scroll-scrubbing) em **60 FPS** usando preloading em \`Blob\` na RAM e decodificação sem B-frames (\`has_b_frames=0\`).

## Inventário Verificado Neste Pacote

- \`01-media/samsung_s26_desktop_gop8.mp4\` — stream desktop 16:9 sem B-frames.
- \`01-media/samsung_s26_mobile_gop4.mp4\` — stream mobile 9:16 sem B-frames.
- \`01-media/samsung_s26_scene1_start.png\` — imagem poster exibida antes de \`readyState >= 2\`.
- \`02-engine/scroll-world.js\` — bundle standalone Vanilla JS para \`<scroll-world>\`.
- \`02-engine/frame-interpolator.ts\` — interpolação física \`smoothDamp\`.
- \`02-engine/landing-preload.ts\` — singleton de prefetch para \`blob:\` URLs + \`warmUpVideoDecoder\`.
- \`02-engine/use-scroll-scrub-video.ts\` — hook React completo (detecta largura \`< 768px\` antes do download).

## Regras Obrigatórias para Agentes de Código

1. **Selecione Desktop vs Mobile antes do download:** Leia \`window.innerWidth < 768\` apenas no cliente para evitar baixar os dois MP4s no celular.
2. **Use Blob ObjectURL antes do scroll:** Carregue o MP4 completo com \`fetch(...).then(r => r.blob())\` e atribua \`URL.createObjectURL(blob)\` ao \`video.src\` para eliminar travamentos por HTTP 206 Byte-Range.
3. **Preserve a hierarquia \`z-index\`:** Coloque o \`<img>\` poster em \`z-index: 0\`, o \`<video>\` em \`z-index: 1\`, vinhetas em \`z-index: 10\` e textos/botões em \`z-index: 20\`.
4. **Use caminhos sem espaços:** Mantenha nomes \`01-media\`, \`02-engine\` e \`03-examples\` para compatibilidade com Next.js \`public/\`, CDNs e scripts POSIX.
5. **Não use \`fastSeek()\` no scrub contínuo:** Atribua \`video.currentTime\` diretamente dentro do lock \`video.seeking\` (\`>= 120ms\` watchdog).

## Playbook por Stack

### Stack A — Next.js (App Router) / React
- Copie \`01-media/*\` -> \`public/media/\`.
- Copie \`02-engine/*.ts\` -> \`src/lib/engine/\`.
- Copie \`03-examples/react-nextjs/GalaxyS26ScrollShowcase.tsx\` -> \`src/components/GalaxyS26ScrollShowcase.tsx\`.
- Ajuste \`VIDEO_DESKTOP_SRC\` para \`"/media/samsung_s26_desktop_gop8.mp4"\`, \`VIDEO_MOBILE_SRC\` para \`"/media/samsung_s26_mobile_gop4.mp4"\` e \`POSTER_SRC\` para \`"/media/samsung_s26_scene1_start.png"\`.

### Stack B — HTML Estático / Astro / Vite / PHP
- Copie \`01-media/\` e \`03-examples/html-standalone/index.html\` mantendo o caminho relativo \`../../01-media/\` ou ajuste para \`./media/\`.
- Se optar pelo Web Component, copie \`02-engine/scroll-world.js\` e use \`03-examples/web-component/index.html\`.

### Stack C — Shopify Liquid / Webflow / WordPress
- Suba os arquivos de \`01-media/\` para os Assets do tema ou CDN com header \`Access-Control-Allow-Origin: *\`.
- Cole o código de \`03-examples/shopify-webflow/embed.html\` trocando as URLs dos vídeos pelas URLs públicas hospedadas.
`;

function wrapHtmlDocument(title: string, bodyContent: string): string {
  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${title}</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    html, body { background: #000; color: #fff; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
  </style>
</head>
<body>
${bodyContent}
</body>
</html>
`;
}

function readRequiredFile(relPath: string): Buffer {
  const fullPath = path.join(ROOT, relPath);
  if (!fs.existsSync(fullPath)) {
    throw new Error(`Starter kit asset missing: ${fullPath}`);
  }
  return fs.readFileSync(fullPath);
}

function main() {
  const desktopMp4 = readRequiredFile("public/generated/samsung_s26_desktop_gop8.mp4");
  const mobileMp4 = readRequiredFile("public/generated/samsung_s26_mobile_gop4.mp4");
  const posterPng = readRequiredFile("public/generated/samsung_s26_scene1_start.png");
  const scrollWorldJs = readRequiredFile("public/embed/scroll-world.js");
  const landingPreloadTs = readRequiredFile("src/lib/engine/landing-preload.ts");
  const frameInterpolatorTs = readRequiredFile("src/lib/engine/frame-interpolator.ts");
  const scrubSeekControllerTs = readRequiredFile("src/lib/engine/scrub-seek-controller.ts");
  const useScrubHookTs = readRequiredFile("src/lib/engine/use-scroll-scrub-video.ts");

  const relativeUrlsForExamples = {
    engineScriptUrl: "../../02-engine/scroll-world.js",
    desktopVideoUrl: "../../01-media/samsung_s26_desktop_gop8.mp4",
    mobileVideoUrl: "../../01-media/samsung_s26_mobile_gop4.mp4",
    posterUrl: "../../01-media/samsung_s26_scene1_start.png",
  };

  const nextPublicMediaUrls = {
    desktopVideoUrl: "/media/samsung_s26_desktop_gop8.mp4",
    mobileVideoUrl: "/media/samsung_s26_mobile_gop4.mp4",
    posterUrl: "/media/samsung_s26_scene1_start.png",
  };

  const standaloneHtml = buildStandaloneHtmlDocument(relativeUrlsForExamples);
  const webComponentHtml = wrapHtmlDocument(
    "Galaxy S26 Ultra — Web Component (<scroll-world>)",
    buildWebComponentSnippet(relativeUrlsForExamples)
  );
  const reactComponentTsx = buildReactNextComponent(nextPublicMediaUrls, "starter-kit");
  const shopifyEmbedHtml = buildShopifyWebflowSnippet(relativeUrlsForExamples);

  const entries: ZipEntryInput[] = [
    { path: "README.md", data: README_MD },
    { path: "AI_AGENT_GUIDE.md", data: AI_AGENT_GUIDE_MD },
    { path: "01-media/samsung_s26_desktop_gop8.mp4", data: desktopMp4, storeOnly: true },
    { path: "01-media/samsung_s26_mobile_gop4.mp4", data: mobileMp4, storeOnly: true },
    { path: "01-media/samsung_s26_scene1_start.png", data: posterPng, storeOnly: true },
    { path: "02-engine/scroll-world.js", data: scrollWorldJs },
    { path: "02-engine/frame-interpolator.ts", data: frameInterpolatorTs },
    { path: "02-engine/landing-preload.ts", data: landingPreloadTs },
    { path: "02-engine/scrub-seek-controller.ts", data: scrubSeekControllerTs },
    { path: "02-engine/use-scroll-scrub-video.ts", data: useScrubHookTs },
    { path: "03-examples/html-standalone/index.html", data: standaloneHtml },
    { path: "03-examples/web-component/index.html", data: webComponentHtml },
    { path: "03-examples/react-nextjs/GalaxyS26ScrollShowcase.tsx", data: reactComponentTsx },
    { path: "03-examples/shopify-webflow/embed.html", data: shopifyEmbedHtml },
  ];

  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  const zipBuffer = buildZipArchive(entries);
  fs.writeFileSync(OUTPUT_ZIP, zipBuffer);

  console.log(
    `Starter kit built: ${OUTPUT_ZIP} (${(zipBuffer.length / (1024 * 1024)).toFixed(2)} MB, ${entries.length} files)`
  );
}

main();
