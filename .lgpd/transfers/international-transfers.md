# Avaliação Consolidada de Transferências Internacionais (`lgpd-international-transfer`)

1. **Rota UE / EEE — Resolução CD/ANPD nº 32/2026 (26/01/2026)**:
   - **Brevo (França / UE)**: Enquadrado no **Art. 33, I da LGPD** por Decisão de Adequação UE/EEE (dispensa SCCs brasileiras; mantém exigência de DPA Art. 39 e transparência).
2. **Demais Jurisdições (EUA / Global) — Resolução CD/ANPD nº 19/2024 (Anexo II)**:
   - **Stripe, Cloudflare R2, Google Gemini, Monid AI, Meta, Google Tag**: Exigem adoção integral das **Cláusulas-Padrão Contratuais brasileiras (Res. 19/2024 Anexo II)** ou instrumento equivalente reconhecido pela ANPD, além de transparência em português ao titular (Art. 16 Res. 19/2024).
3. **Medidas Técnicas Suplementares**: TLS em trânsito, remoção automática de EXIF/GPS antes do upload ao R2, `pii-sanitizer` em telemetria, AES-256-GCM + blind index para campos sensíveis.
