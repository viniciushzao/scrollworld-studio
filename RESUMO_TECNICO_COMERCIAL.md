# Resumo Técnico-Comercial: ScrollWorld Studio

## 1. O que é o ScrollWorld Studio?

O ScrollWorld Studio é uma plataforma SaaS no-code.
A ferramenta cria experiências web imersivas controladas pela rolagem da página (*scrollytelling*).
O usuário controla o vídeo quadro a quadro com o movimento do dedo ou mouse a 60 quadros por segundo.
A plataforma usa inteligência artificial para gerar cenas, transições e mundos visuais contínuos sem cortes.

---

## 2. O Problema que Resolvemos

| Abordagem Tradicional | Limitação Comercial e Técnica | Solução ScrollWorld Studio |
| :--- | :--- | :--- |
| **Landing Pages Estáticas** | Baixo engajamento e alta taxa de rejeição de visitantes. | O visitante interage ativamente com o produto durante a leitura. |
| **Modelos 3D Web (Three.js/WebGL)** | Arquivos pesados (50MB+), lentos para carregar e travam celulares comuns. | Vídeo ultra-otimizado com início instantâneo e zero travamento mobile. |
| **Vídeos Tradicionais (Play/Pause)** | O visitante ignora o botão play e consome o conteúdo de forma passiva. | A rolagem da página comanda o avanço do vídeo em sincronia com o texto. |
| **Produção 3D Profissional** | Semanas de trabalho com custo elevado por agências especializadas. | Criação de experiências de padrão Apple em minutos via inteligência artificial. |

---

## 3. Proposta de Valor

1. **Aumento de Retenção de Clientes**: As páginas aumentam o tempo médio de permanência em até 3 vezes.
2. **Carregamento Imediato**: A tecnologia inicia a visualização sem barra de progresso demorada.
3. **Compatibilidade Total**: A engine roda com fluidez em celulares Android, iPhones antigos e computadores de entrada.
4. **Instalação em Um Clique**: O cliente instala a experiência em qualquer site copiando apenas uma linha de código HTML.
5. **Autonomia Criativa Total**: Profissionais de marketing e designers criam campanhas cinematográficas sem escrever código.

---

## 4. Como Funciona a Tecnologia

```mermaid
flowchart LR
    A["1. Entrada do Usuário (Prompt ou Imagens)"] --> B["2. IA de Roteiro e Cenas (Google Gemini)"]
    B --> C["3. IA de Vídeo Contínuo (Seedance 2.0)"]
    C --> D["4. Transcodificação em Nuvem (FFmpeg)"]
    D --> E["5. Motor de Scrub Web (60 FPS Sem Buffering)"]
```

1. **Entrada Simples**: O usuário informa o produto, tema ou envia suas fotos no Studio.
2. **Geração Guiada por IA**: O Google Gemini planeja o roteiro e gera os primeiros quadros em alta definição.
3. **Criação de Vídeo Contínuo**: A inteligência artificial gera transições contínuas sem cortes visíveis entre as cenas.
4. **Otimização de Vídeo**: O sistema processa o arquivo em formato leve para decodificação instantânea por hardware.
5. **Distribuição Global**: A Cloudflare R2 entrega o conteúdo por streaming sem consumir o plano de dados do usuário.

---

## 5. Formatos de Exportação e Integração

O cliente exporta a experiência para qualquer ecossistema digital existente:

* **Web Component Universal**: `<scroll-world project-id="seu-id"></scroll-world>`
* **Lojas Virtuais**: Compatível com Shopify, Nuvemshop, WooCommerce e VTEX.
* **Construtores de Sites**: Compatível com Webflow, WordPress, Framer e Wix.
* **Aplicações Modernas**: Componente pronto para React, Next.js, Vue e Angular.

---

## 6. Modelo de Negócio

* **Plano Starter (Pay-as-you-go)**: Recargas de créditos para criação de projetos avulsos.
* **Plano Creator Pro (Assinatura Mensal)**: Projetos ilimitados, remoção de marca d'água e suporte prioritário.
* **Plano Studio / Agências (Assinatura Anual)**: Múltiplos membros de equipe, domínios personalizados e CDN dedicada.
