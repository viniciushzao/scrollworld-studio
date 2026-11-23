# SPEC.md — Especificação Técnica: Sistema de Verificação de Email Transacional (OTP + Brevo)

> **Documento:** `SPEC.md`  
> **Alvo de Execução:** Google Antigravity (Spec-Driven Development) — ScrollWorld Studio  
> **Linguagem Principal:** TypeScript (Strict Mode)  
> **ORM & Banco:** Prisma ORM + PostgreSQL (com fallback em memória determinístico para dev/testes)  
> **Provedor Transacional:** Brevo (`@getbrevo/brevo` / REST API v3)  
> **Escopo:** Integração não-destrutiva no ScrollWorld Studio com herança de identidade visual, máquina de estados de ativação de conta (`PENDENTE` -> `ATIVO`), liberação condicionada de US$ 2,00 de bônus de boas-vindas, webhooks de monitoramento e suíte de testes automatizados (TDD).

---

## 1. Visão Geral e Objetivos do Sistema

Este documento especifica a arquitetura, contratos de dados, segurança, identidade visual, endpoints, webhooks e telemetria para a implementação do **Sistema de Verificação de Email via Código Único (OTP - One-Time Password)** integrado à **Brevo** no **ScrollWorld Studio**.

### 1.1. Objetivos Principais
1. **Validação de Titularidade:** Garantir que apenas o real proprietário do endereço de email ative o cadastro no sistema.
2. **Máquina de Estados Estrita (`PENDENTE` $\rightarrow$ `ATIVO`):** Impedir o acesso às rotas críticas do Studio (`/studio`, geração de mundos, consumo de IA) enquanto a conta estiver na "Sala de Espera" (`PENDENTE`).
3. **Proteção de Créditos de Boas-Vindas (US$ 2,00):** O usuário recém-cadastrado inicia com saldo **US$ 0,00** enquanto estiver `PENDENTE`. O crédito inicial padrão foi reduzido para **US$ 2,00** (`DEFAULT_INITIAL_BALANCE = 2.00`) e só é creditado de forma idempotente após a validação bem-sucedida do código OTP.
4. **Entrega Transacional de Alta Confiabilidade:** Utilizar a infraestrutura da Brevo (REST API v3 / `@getbrevo/brevo`, autenticada via SPF, DKIM e DMARC).
5. **Fidelidade Visual (Design System Inheritance):** O componente de interface de verificação (UI) e o template HTML do email transacional herdam a paleta de cores dark/cinematic, tipografia, bordas e logotipo do ScrollWorld Studio.
6. **Monitoramento em Tempo Real via Webhooks:** Rastrear o ciclo de vida completo de cada email disparado (enviado, entregue, aberto, *hard bounce*, *soft bounce*, denúncia de spam) para proteção da reputação do domínio.

---

## 2. Arquitetura e Fluxo de Funcionamento

```
[Usuário no Site] 
       │
       ├── 1. Submete Cadastro (POST /api/auth/register)
       ▼
[Backend TypeScript]
       ├── 2. Cria/Atualiza Usuário com status = 'PENDENTE' e Saldo = $0.00
       ├── 3. Gera código CSPRNG de 6 dígitos (crypto.randomInt)
       ├── 4. Aplica Hash HMAC-SHA256 no código e salva com TTL = 15 min
       ├── 5. Chama Serviço Brevo (@getbrevo/brevo / API v3)
       ▼
[API Brevo v3] ──(Disparo SMTP/API)──► [Caixa de Entrada do Usuário]
       │                                      │
       ├── 6. Envia Eventos Assíncronos       ├── 7. Usuário lê código de 6 dígitos
       ▼                                      ▼
[Webhook: POST /api/webhooks/brevo]    [Tela de Verificação: /verify-email]
       │                                      │
       ▼                                      ├── 8. Envia Código (POST /api/auth/verify-email)
[Monitoramento & Logs de Entrega]             ▼
                                       [Backend Valida Hash + Cronômetro + Tentativas]
                                              │
                                              └── 9. Atualiza status = 'ATIVO', invalida OTP e libera $2.00
```

---

## 3. Modelagem de Dados e Contratos TypeScript

### 3.1. Tipos e Interfaces Principais (`src/types/email-verification.types.ts`)

```typescript
export type AccountStatus = 'PENDENTE' | 'ATIVO' | 'BLOQUEADO';

export type EmailDeliveryStatus =
  | 'QUEUED'
  | 'SENT'
  | 'DELIVERED'
  | 'OPENED'
  | 'SOFT_BOUNCE'
  | 'HARD_BOUNCE'
  | 'INVALID_EMAIL'
  | 'SPAM_COMPLAINT'
  | 'BLOCKED'
  | 'ERROR';

export interface UserVerificationState {
  userId: string;
  email: string;
  nome: string;
  status: AccountStatus;
  emailVerifiedAt: Date | null;
}

export interface OtpVerificationRecord {
  id: string;
  userId: string;
  email: string;
  codeHash: string;         // Hash HMAC-SHA256 do código de 6 dígitos (nunca salvar em texto puro)
  attempts: number;         // Contador de tentativas (máximo: 5)
  maxAttempts: number;      // Padrão: 5
  expiresAt: Date;          // Timestamp atual + 15 minutos
  lastSentAt: Date;         // Controle de cooldown de reenvio (60 segundos)
  consumedAt: Date | null;  // Preenchido ao validar com sucesso
  createdAt: Date;
}

export interface EmailDeliveryLog {
  id: string;
  userId: string;
  email: string;
  brevoMessageId: string;
  templateOrSubject: string;
  status: EmailDeliveryStatus;
  rawWebhookPayload?: Record<string, unknown>;
  errorReason?: string | null;
  updatedAt: Date;
  createdAt: Date;
}
```

### 3.2. Regras de Negócio e Segurança do Código OTP
* **Geração Criptográfica:** Uso obrigatório de `crypto.randomInt(100000, 999999).toString()` do módulo nativo `node:crypto` (proibido o uso de `Math.random()`).
* **Armazenamento Seguro:** O código de 6 dígitos sofre hash via `HMAC-SHA256` (usando a chave secreta `OTP_SECRET`) antes de ser persistido no banco/memória.
* **Comparação em Tempo Constante:** A verificação entre o hash do código digitado e o hash salvo usa `crypto.timingSafeEqual` para evitar ataques de temporização (*timing attacks*).
* **Validade (TTL):** Exatamente **15 minutos** (`900.000 ms`) após a emissão.
* **Proteção contra Força Bruta:** Máximo de **5 tentativas incorretas** por código emitido. Ao atingir a 5ª falha, o código é imediatamente invalidado (`429 Too Many Requests`).
* **Cooldown de Reenvio:** Mínimo de **60 segundos** entre solicitações de envio para o mesmo endereço de email, e limite máximo de **5 reenvios por hora** por IP/Email.
* **Regra de Créditos ($2.00):** `CreditRepository.DEFAULT_INITIAL_BALANCE = 2.00`. Usuários com status `PENDENTE` possuem saldo `$0.00`. Ao ativar a conta (`status = 'ATIVO'`), o usuário recebe o saldo inicial de `$2.00`.

---

## 4. Especificação de Endpoints (API Contracts)

Todos os endpoints validam entradas utilizando `zod` e retornam respostas padronizadas em JSON.

### 4.1. `POST /api/auth/register`
Cria o registro na "Sala de Espera" (`PENDENTE`), mantém saldo inicial em `$0.00`, gera o OTP e aciona o envio pela Brevo. Aceita tanto o payload canônico (`name`, `email`, `password`, `confirmPassword`, `termsAccepted`) quanto o formato simplificado (`nome`, `email`, `senha`).

* **Response `201 Created`:**
```json
{
  "success": true,
  "user": {
    "id": "usr_98a7s9d8f7",
    "email": "maria@exemplo.com.br",
    "name": "Maria Silva",
    "role": "CREATOR",
    "status": "PENDENTE"
  },
  "initialBalance": 0,
  "requiresEmailVerification": true,
  "callbackUrl": "/verify-email",
  "data": {
    "userId": "usr_98a7s9d8f7",
    "email": "maria@exemplo.com.br",
    "status": "PENDENTE",
    "expiresInSeconds": 900,
    "resendCooldownSeconds": 60
  },
  "message": "Cadastro iniciado. Enviamos um código de 6 dígitos para o seu email."
}
```

### 4.2. `POST /api/auth/verify-email`
Recebe o código digitado pelo usuário (`codigo` ou `code`), valida o cronômetro, confere o hash, ativa a conta (`ATIVO`), libera os **US$ 2,00** de créditos iniciais e atualiza o cookie de sessão JWT com `status: 'ATIVO'`.

* **Request Body:**
```json
{
  "email": "maria@exemplo.com.br",
  "codigo": "482910"
}
```
* **Response `200 OK` (Sucesso):**
```json
{
  "success": true,
  "data": {
    "status": "ATIVO",
    "verifiedAt": "2026-10-26T14:00:00.000Z",
    "creditsGranted": 2.00
  },
  "message": "Email verificado com sucesso! Sua conta está ativa."
}
```
* **Responses de Erro:**
  * `400 Bad Request` (`CODE_INVALID`): Código incorreto (retorna também `remainingAttempts`).
  * `410 Gone` (`CODE_EXPIRED`): O prazo de 15 minutos expirou.
  * `429 Too Many Requests` (`MAX_ATTEMPTS_EXCEEDED`): Limite de 5 tentativas estourado; código invalidado.
  * `409 Conflict` (`ALREADY_VERIFIED`): A conta já está com status `ATIVO`.

### 4.3. `POST /api/auth/resend-verification`
Invalida qualquer código anterior pendente, sorteia um novo código de 6 dígitos, reinicia o cronômetro de 15 minutos e dispara novo email via Brevo (respeitando o cooldown de 60 segundos).

### 4.4. `POST /api/webhooks/brevo`
Endpoint receptor de eventos transacionais disparados pelos servidores da Brevo.
* **Segurança do Webhook:** Validação de token secreto no cabeçalho/query (`?token=BREVO_WEBHOOK_SECRET`, `Authorization: Bearer <token>` ou `x-brevo-Linear-token` / `x-sib-webhook-secret`) com comparação segura.
* **Eventos Tratados:** `request`, `sent`, `delivered`, `unique_opened`, `opened`, `soft_bounce`, `deferred`, `hard_bounce`, `invalid_email`, `spam`, `complaint`. Endereços com `hard_bounce` ou `spam` entram na lista de supressão e bloqueiam futuros envios.

### 4.5. `GET /api/internal/email-health`
Endpoint protegido que retorna métricas consolidadas de entregabilidade (enviados nas últimas 24h, taxa de entrega, taxa de conversão, taxa de bounce, alerta se bounce > 2% e tempo médio de ativação).

---

## 5. Identidade Visual e Padrões de UI/UX

### 5.1. Extração Automática de Design Tokens (`.agents/artifacts/design-context.json`)
Herdar as variáveis de `tailwind.config.ts` e `src/app/globals.css` do ScrollWorld Studio:
* Fundo Dark Obsidian (`#050505` / `#0a0a0c`), superfícies glassmorphism (`rgba(255,255,255,0.03)`), destaque âmbar/dourado (`#f59e0b`) e azul/ciano (`#3b82f6`).
* Tipografia `Inter` / `Syne` / `JetBrains Mono`.

### 5.2. Interface de Verificação (`/verify-email` e `EmailVerificationForm.tsx`)
1. **Inputs de 6 Dígitos Separados:** `inputMode="numeric"`, `pattern="[0-9]*"`, `maxLength={1}`, auto-focus ao digitar, retorno no `Backspace`, suporte a `Ctrl+V / Cmd+V` com submissão automática e `autocomplete="one-time-code"`.
2. **Feedback Visual e Cronômetro:** Contagem regressiva de 60 segundos para reenvio, estados de loading, erro e sucesso com redirecionamento para `/studio`.

---

## 6. Variáveis de Ambiente Necessárias (`.env.example`)

```ini
# Brevo Transactional Email Configuration
BREVO_API_KEY="xkeysib-..."
BREVO_SENDER_NAME="ScrollWorld Studio"
BREVO_SENDER_EMAIL="nao-responda@scrollworld.studio"
BREVO_WEBHOOK_SECRET="whsec_token_secreto_para_validar_webhooks"

# OTP Security Configuration
OTP_SECRET="chave_hmac_sha256_com_pelo_menos_32_caracteres"
OTP_TTL_MINUTES="15"
OTP_MAX_ATTEMPTS="5"
OTP_RESEND_COOLDOWN_SECONDS="60"
```

---

## 7. Critérios de Aceite e Testes Obrigatórios (Gate de Qualidade)

A suíte `tests/email-verification.spec.ts` deve validar todos os 7 cenários obrigatórios:
1. Geração CSPRNG de 6 dígitos e validação HMAC-SHA256 (`timingSafeEqual`).
2. Criação de usuário com status inicial `'PENDENTE'`, saldo `$0.00` e disparo via cliente Brevo.
3. Transição de `'PENDENTE'` para `'ATIVO'` dentro de 15 minutos e liberação exata de `US$ 2,00` de créditos iniciais.
4. Rejeição por expiração após 15 minutos (`410 Gone`).
5. Invalidação do código após 5 tentativas incorretas consecutivas (`429 Too Many Requests`).
6. Respeito ao cooldown de 60 segundos no reenvio de código (`429 Too Many Requests`).
7. Processamento de Webhooks da Brevo (`delivered`, `hard_bounce`, `spam`) e validação de token secreto (`401 Unauthorized`).
