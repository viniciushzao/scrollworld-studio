# Relatório de Impacto à Proteção de Dados (RIPD — Art. 38 LGPD e Art. 16 ECA Digital)

> **⏸ CHECKPOINT JURÍDICO:** Este relatório técnico requer validação do Encarregado e assessoria jurídica antes de publicação externa do resumo exigido pelo Decreto nº 12.880/2026, Art. 47, § 1º.

## 1. Escopo e Necessidade
- **Sistema**: Orbit Flow Space — geração de mundos interativos 60 FPS com IA generativa (Categoria Presumida #7 do Guia ANPD ECA Digital out/2026).
- **Critérios de Alto Risco (Res. CD/ANPD nº 2/2022, Art. 4º)**: Uso de tecnologia emergente/IA generativa e potencial acesso por adolescentes/crianças.

## 2. Análise de Riscos (LINDDUN + IA + ECA Digital)
| Risco | Impacto | Mitigação Técnica Implementada | Risco Residual |
|---|---|---|---|
| Perfilamento publicitário de menores (ECA Arts. 22 e 26) | Alto | Dual-lock em `TrackingScripts.tsx`: pixels bloqueados sem consentimento explícito e sem `ageBand === "ADULT"`. | Baixo |
| Metadados de geolocalização/dispositivo em fotos enviadas | Alto | Validação de magic bytes, reencodificação e strip automático de EXIF/GPS antes do R2. | Baixo |
| Coleta excessiva de documentos na aferição etária (ECA Art. 13) | Alto | `AgeAssurance` armazena apenas `ageBand`, `source` e `method`; zero armazenamento de documento/biometria bruta. | Baixo |
| Adulteração de trilhas probatórias de consentimento e DSAR | Médio | `AuditLogEntry` com `pg_advisory_xact_lock`, hash chain SHA-256 e triggers SQL append-only. | Baixo |
| Conteúdo abusivo/exploração envolvendo menores (ECA Art. 27–30) | Alto | Endpoint `/api/eca/report` com identificação do notificante, retenção de 6 meses e fluxo de contestação. | Médio (exige operação humana) |
| Síntese generativa e transferência EUA (`Google Gemini` e `Monid AI`) | Alto | Envio restrito de mídia sem EXIF/GPS e prompts sanitizados; requer DPA sem treinamento secundário e SCCs brasileiras (Res. 19/2024 Anexo II). | Médio (pendente assinatura SCCs/DPA) |
