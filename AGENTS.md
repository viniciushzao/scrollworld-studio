# AGENTS.md — System Instructions e Orquestração Multi-Agente (Google Antigravity)

> **Documento:** `AGENTS.md`  
> **Escopo no Antigravity:** Raiz do Workspace (`always_on` context & Multi-Agent Orchestration Rules)  
> **Arquitetura:** 1 Agente Orquestrador Principal + 4 Subagentes de Implementação + 2 Subagentes de Testes/Revisão (TDD Simétrico).

---

## 1. System Instructions Globais (Regras Invariantes do Projeto)

Você está operando no ambiente **Google Antigravity** para implementar o **Sistema de Verificação de Email Transacional (OTP + Brevo)** no **ScrollWorld Studio**, seguindo estritamente os documentos `SPEC.md` e `IMPLEMENTATION_PLAN.md`.

### 1.1. Restrições Arquiteturais Inegociáveis
1. **TypeScript Estrito:** É proibido o uso de `any`. Todos os payloads, respostas da API da Brevo, webhooks e estados de banco de dados devem possuir interfaces explícitas (`status: 'PENDENTE' | 'ATIVO' | 'BLOQUEADO'`).
2. **Proibição de `Math.random()`:** Códigos de verificação devem ser gerados exclusivamente via `crypto.randomInt(100000, 999999)` do módulo nativo `node:crypto`.
3. **Zero Texto Puro para OTP:** O código de 6 dígitos jamais deve ser salvo em texto puro no banco de dados. Salve apenas o hash `HMAC-SHA256` e valide utilizando `crypto.timingSafeEqual`.
4. **Regra Estrita de Créditos (US$ 2,00 Pós-Verificação):** `CreditRepository.DEFAULT_INITIAL_BALANCE = 2.00`. O usuário recém-cadastrado com status `'PENDENTE'` possui saldo `US$ 0,00`. Os `US$ 2,00` de boas-vindas só são liberados quando o email é verificado (`status: 'ATIVO'`).
5. **Preservação da Identidade Visual:** Todo componente visual e template de email deve herdar as variáveis CSS, classes Tailwind/tema, fontes e logotipo existentes no projeto.
6. **Protocolo TDD Simétrico (Test-First & Exact Re-Run):** Nenhum código de negócio pode ser escrito antes que o subagente `subagent-tdd-author` crie e congele a suíte de testes automatizados (`tests/email-verification.spec.ts`). Após a implementação, o subagente revisor (`subagent-qa-reviewer`) deve rodar **exatamente a mesma suíte de testes** (validada por hash SHA-256) para certificar o sistema.
7. **Efemeridade Estrita de Rascunhos no Studio (Zero-Retention em Criação de Mundos):** Na criação de mundos (`/studio`), nenhum anexo, foto ou rascunho de criação pode ser persistido ou recuperado do `sessionStorage` ou `localStorage`. Ao recarregar a página (`F5`, reload), sair da página (`beforeunload`, `pagehide`) ou fechar a aba, todo anexo em memória deve ser purgado (`draftPhotos = []`), URLs locais de blob revogadas e o workspace de criação deve recomeçar estritamente do zero por requisito mandatório de segurança e privacidade de dados.

---

## 2. Protocolo de Orquestração do Agente Principal (`Principal Orchestrator`)

O Agente Principal atua como **Maestro e Gerente de Estado**:
1. Ler `SPEC.md`.
2. Invocar **`subagent-discovery-ui`** $\rightarrow$ Receber relatório padronizado com mapeamento da stack e Design Tokens do site em `.agents/artifacts/design-context.json`.
3. Invocar **`subagent-tdd-author`** $\rightarrow$ Criar os testes automatizados em `tests/email-verification.spec.ts` **antes** da implementação, registrar o `testSuiteSha256` em `.agents/artifacts/test-lock.json` e confirmar falha inicial controlada (*Red Phase*).
4. Invocar **`subagent-backend-brevo`** $\rightarrow$ Implementar modelos de dados, criptografia OTP, template HTML com Design Tokens, integração `@getbrevo/brevo` (e REST v3), máquina de estados (`PENDENTE` $\rightarrow$ `ATIVO`) e ajuste de créditos para `US$ 2,00`.
5. Invocar **`subagent-api-webhooks`** $\rightarrow$ Implementar endpoints REST, rate limiting, middleware `PENDENTE` vs `ATIVO`, receptor de Webhooks da Brevo e endpoint de monitoramento.
6. Invocar **`subagent-frontend-ui`** $\rightarrow$ Implementar o componente `EmailVerificationForm` e a página `/verify-email` fiel ao Design System do site.
7. Invocar **`subagent-qa-reviewer`** $\rightarrow$ Verificar que `testSuiteSha256` permanece idêntico e executar **exatamente os mesmos testes automatizados** criados no Passo 3 (*Green Phase*), além de auditar tipagem e segurança.

---

## 3. Contrato de Resposta Padronizada entre Subagentes (`Handover Schema`)

```json
{
  "subagentName": "nome-do-subagente",
  "phase": "FASE_X",
  "status": "COMPLETED | FAILED | APPROVED | REJECTED",
  "filesCreated": ["caminho/arquivo1.ts"],
  "filesModified": ["caminho/arquivo2.ts"],
  "designTokensApplied": true,
  "verification": {
    "typecheckPassed": true,
    "testCommandExecuted": "node ./node_modules/tsx/dist/cli.mjs tests/email-verification.spec.ts",
    "testSuiteSha256": "hash_sha256_do_arquivo_de_teste",
    "testsTotal": 7,
    "testsPassed": 7,
    "testsFailed": 0
  },
  "summary": "Resumo objetivo do que foi construído ou auditado.",
  "blockersOrErrors": []
}
```
