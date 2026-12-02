# Runbook de Resposta a Incidentes de Segurança (Res. CD/ANPD nº 15/2024)

## 1. Contenção Imediata (`T+0`)
1. Registrar data e hora exatas de ciência (`T+0`) em `.lgpd/incidents/log.md`.
2. Revogar sessões/tokens afetados via `session-revocation-store.ts`, rotacionar segredos (`JWT_SECRET`, `PRIVACY_FIELD_KEY_V*`, chaves R2/Stripe/Brevo) e preservar logs sem sobrescrever evidências.

## 2. Triagem Cumulativa de Risco (Art. 5º da Res. 15/2024)
Avaliar se o incidente acarreta **risco ou dano relevante** aos titulares (critérios cumulativos: afetação de interesses/direitos fundamentais + categoria de dados sensíveis/financeiros/de menores/em larga escala).

## 3. Prazos de Comunicação à ANPD e Titulares
- **Controlador Padrão**: **3 dias úteis** da ciência (`T+0`).
- **ATPP Elegível (Res. 2/2022 + Res. 15/2024)**: **6 dias úteis** (prazo em dobro).
- **Registro Interno Obrigatório (Art. 10 Res. 15/2024)**: Manter registro por **no mínimo 5 anos**, mesmo para incidentes não comunicados.
