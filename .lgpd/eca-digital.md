# Avaliação ECA Digital — Lei nº 15.211/2025 e Decreto nº 12.880/2026

- **Data da avaliação**: 2026-12-01 | **Próxima revisão**: 2027-06-01 (reavaliar após Guia final de aferição de idade da ANPD)
- **Categoria presumida (Guia ANPD out/2026)**: **7. Sistemas de inteligência artificial generativa**
- **Papel no ecossistema**: **B. Fornecedor de aplicação web (SaaS IA generativa)**
- **Modulação (Art. 39)**: Aplicação web sem feed social infinito, sem chat aberto entre desconhecidos, sem loot boxes e sem monetização de conteúdo infantil.

## Controles Técnicos Mapeados e Implementados
- [x] **Bloqueio de ad-tech para `< 18` e não aferidos (Arts. 22 e 26)**: `TrackingScripts.tsx` exige `orbitflow_ad_consent === "granted"` e `orbitflow_age_band === "ADULT"`.
- [x] **Aferição sem desvio de finalidade (Art. 13)**: `AgeAssurance` (`src/lib/privacy/age-assurance.ts`) registra apenas faixa etária, origem e método.
- [x] **Vinculação a responsável até 16 anos (Art. 24)**: Modelos `Guardian` e `MinorLink` definidos no `prisma/schema.prisma`, com `cpfCiphertext` (AES-256-GCM) e `cpfBlindIndex`.
- [x] **Sem dark patterns no consentimento (Art. 18 § 2º; Decreto Art. 10)**: `ConsentBanner.tsx` oferece botões equivalentes para rejeitar e aceitar cookies opcionais.
- [x] **Canal de denúncia, retirada e contestação (Arts. 27–30)**: `/api/eca/report` (`POST` com identificação obrigatória pelo Art. 29 § 2º; `PATCH` para recurso do Art. 30; retenção 6 meses pelo Art. 15 Marco Civil).
- [ ] **Operação pendente**: Integrar fluxo de onboarding etário na UI de cadastro/perfil após publicação do Guia definitivo de aferição de idade da ANPD (fiscalização prevista a partir de jan/2027).
