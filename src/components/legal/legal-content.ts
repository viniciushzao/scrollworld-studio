export type LegalLocale = "pt-BR" | "en" | "zh-CN";
export type LegalDocTab = "terms" | "privacy";

export interface LegalSection {
  title: string;
  items: string[];
}

export interface LegalDocumentBundle {
  modalTitle: string;
  modalSubtitle: string;
  termsTabLabel: string;
  privacyTabLabel: string;
  lastUpdatedLabel: string;
  lastUpdatedDate: string;
  contactLabel: string;
  contactEmail: string;
  termsSections: LegalSection[];
  privacySections: LegalSection[];
}

const PT_BR_LEGAL: LegalDocumentBundle = {
  modalTitle: "Documentos Legais • Orbit Flow Space",
  modalSubtitle: "Transparência contratual, privacidade (LGPD/GDPR) e regras de uso da plataforma.",
  termsTabLabel: "Termos de Uso",
  privacyTabLabel: "Política de Privacidade",
  lastUpdatedLabel: "Última atualização",
  lastUpdatedDate: "01 de dezembro de 2026",
  contactLabel: "Contato e Encarregado de Dados (DPO)",
  contactEmail: "admin_@orbitflow.space",
  termsSections: [
    {
      title: "1. Aceitação e Elegibilidade",
      items: [
        "Ao criar conta, acessar ou gerar experiências no Orbit Flow Space (https://orbitflow.space), você concorda integralmente com estes Termos de Uso.",
        "O uso requer capacidade civil legal e endereço de e-mail válido. Não permitimos contas descartáveis, aliases duplicados para abuso de bônus ou automações abusivas.",
      ],
    },
    {
      title: "2. Descrição do Serviço e Studio 60 FPS",
      items: [
        "O Orbit Flow Space fornece ferramentas web para transformar sequências de imagens (PNG, JPG ou WebP até 15 MB por arquivo) e prompts em mundos interativos com vídeo a 60 FPS.",
        "As gerações e exportações web (<orbit-flow> e pacote standalone) operam conforme os limites técnicos do plano e do saldo disponível na conta.",
      ],
    },
    {
      title: "3. Cadastro, Verificação OTP e Autenticação Social",
      items: [
        "Contas criadas por e-mail nascem com status PENDENTE e exigem verificação via código OTP de 6 dígitos (validade de 15 minutos e limite de 5 tentativas).",
        "O acesso via Google ou GitHub OAuth 2.0 exige que o endereço de e-mail principal esteja verificado no respectivo provedor.",
        "Você é responsável pela confidencialidade da sua senha e por toda atividade realizada em sessões autenticadas.",
      ],
    },
    {
      title: "4. Créditos, Pagamentos via Stripe e Estornos",
      items: [
        "Após a ativação da conta (status ATIVO), liberamos US$ 2,00 em créditos iniciais de boas-vindas, uma única vez por usuário verificado.",
        "No modo Sequência de Fotos do Studio, cada transição entre quadros possui custo transparente de US$ 3,49 USD exibido antes do disparo; a geração fica bloqueada quando o saldo é insuficiente.",
        "Recargas e assinaturas (Creator Pro e Studio Team) são processadas via Stripe. Estornos (chargebacks) ou falhas críticas de integridade podem suspender a conta (BLOQUEADO) e revogar benefícios PRO.",
      ],
    },
    {
      title: "5. Propriedade Intelectual e Uso Aceitável",
      items: [
        "Você mantém a titularidade sobre as imagens enviadas e sobre os mundos gerados para seus projetos comerciais ou pessoais.",
        "Você declara possuir direitos e licenças sobre todo conteúdo enviado e concorda em não enviar arquivos maliciosos (SVG/políglotas/scripts), material ilegal ou conteúdo de terceiros sem autorização.",
        "Tentativas de acesso não autorizado entre contas (BOLA/BFLA), bypass de assinatura, SSRF ou exploração automatizada resultam em bloqueio imediato.",
      ],
    },
    {
      title: "6. Limitação de Responsabilidade e Foro",
      items: [
        "Os modelos de IA generativa operam em melhor esforço e podem sofrer indisponibilidade temporária de subprocessadores ou ajuste de latência.",
        "Estes Termos seguem as leis da República Federativa do Brasil, sem prejuízo de direitos imperativos de consumidores aplicáveis.",
      ],
    },
  ],
  privacySections: [
    {
      title: "1. Dados Pessoais Coletados",
      items: [
        "Cadastro e Perfil: nome, endereço de e-mail (e forma canônica para prevenção de abuso de bônus), papel na plataforma, status de verificação e foto de avatar quando fornecida por OAuth.",
        "Credenciais e OTP: senhas recebem hash criptográfico scrypt individual; códigos OTP de verificação são salvos exclusivamente em hash HMAC-SHA256.",
        "Pagamentos: identificadores de cliente, faturas e assinaturas retornados pelo Stripe. Nunca coletamos ou armazenamos números completos de cartão de crédito.",
      ],
    },
    {
      title: "2. Tratamento de Mídias e Efemeridade no Studio (Zero-Retention)",
      items: [
        "Upload Seguro: imagens enviadas passam por validação de assinatura binária (magic bytes), reencodificação e remoção automática de metadados EXIF/GPS para proteger sua privacidade.",
        "Isolamento Multi-Tenant: arquivos validados enviados via POST /api/upload e projetos salvos ficam segregados por usuário em armazenamento Cloudflare R2 com controle de acesso autenticado, removidos na exclusão de conta (DELETE /api/auth/me).",
        "Rascunhos Efêmeros do Studio: o estado de edição da sequência e previews locais ficam apenas na memória volátil da aba (sem localStorage/sessionStorage) e reiniciam do zero ao recarregar ou fechar a janela.",
      ],
    },
    {
      title: "3. Subprocessadores e Transferência Internacional",
      items: [
        "Utilizamos subprocessadores estritamente necessários à operação: Stripe (pagamentos), Brevo (e-mails transacionais OTP — União Europeia sob Decisão de Adequação Res. CD/ANPD nº 32/2026), Cloudflare R2, Google Gemini e Monid AI (EUA/Global sob Cláusulas-Padrão Contratuais da Res. CD/ANPD nº 19/2024).",
        "Eventos internos de telemetria passam por sanitização automática de dados pessoais (pii-sanitizer) antes da gravação.",
      ],
    },
    {
      title: "4. Cookies, Consentimento e Proteção de Menores (ECA Digital)",
      items: [
        "Cookies Essenciais: authjs.session-token, __Secure-authjs.session-token, next-auth.session-token e __Secure-next-auth.session-token (HTTP-only para sessão), além de oauth_state (anti-CSRF no login social).",
        "Preferências e Ad-Tech: orbitflow_theme, orbitflow_locale, orbitflow_ad_consent e orbitflow_age_band. Scripts opcionais (Meta Pixel/Google Tag) só executam após consentimento explícito e são bloqueados para menores de 18 anos (Lei nº 15.211/2025, Arts. 22 e 26).",
      ],
    },
    {
      title: "5. Prazos de Retenção e Expurgo Automático",
      items: [
        "Códigos OTP expirados ou utilizados: expurgados em 24 horas.",
        "Fila de eventos processados: 7 dias • Logs técnicos de pipeline: 14 dias • Webhooks processados: 30 dias • Logs de entrega de e-mail: 60 dias • Eventos de analytics: 90 dias • Denúncias ECA Digital (Art. 27 § 2º / Marco Civil Art. 15): mínimo de 6 meses.",
      ],
    },
    {
      title: "6. Seus Direitos (LGPD Art. 18, Art. 20 e ECA Digital)",
      items: [
        "Portabilidade e Correção: exporte dados em JSON via /api/auth/export, corrija cadastro em PATCH /api/me/profile e solicite revisão de decisões automatizadas em /api/dsar/automated-review.",
        "Exclusão e Revogação: revogue consentimentos em /api/consent/revoke ou exclua a conta via DELETE /api/auth/me; denúncias de conteúdo abusivo (Arts. 28–30 ECA) operam em /api/eca/report.",
        "Para dúvidas de privacidade ou solicitações do titular, escreva para admin_@orbitflow.space.",
      ],
    },
  ],
};

const EN_LEGAL: LegalDocumentBundle = {
  modalTitle: "Legal Policies • Orbit Flow Space",
  modalSubtitle: "Service terms, GDPR/LGPD privacy protections, and platform rules.",
  termsTabLabel: "Terms of Service",
  privacyTabLabel: "Privacy Policy",
  lastUpdatedLabel: "Last updated",
  lastUpdatedDate: "December 1, 2026",
  contactLabel: "Privacy & Support Contact",
  contactEmail: "admin_@orbitflow.space",
  termsSections: [
    {
      title: "1. Acceptance and Eligibility",
      items: [
        "By creating an account, signing in, or generating worlds on Orbit Flow Space (https://orbitflow.space), you agree to these Terms of Service.",
        "You must hold legal capacity and provide a valid verified email address. Disposable domains, alias duplicates for bonus abuse, and abusive automation are prohibited.",
      ],
    },
    {
      title: "2. Service Description (60 FPS Studio)",
      items: [
        "Orbit Flow Space turns photo sequences (PNG, JPG, or WebP up to 15 MB per file) and prompts into continuous 60 FPS scroll-driven web experiences.",
        "Generation and standalone exports (<orbit-flow> Web Component and bundle) operate according to plan limits and available credit balance.",
      ],
    },
    {
      title: "3. Email Verification and Social OAuth",
      items: [
        "Email signups start with PENDENTE status and require confirmation via a 6-digit OTP code (15-minute TTL, max 5 failed attempts).",
        "Google and GitHub OAuth 2.0 require a verified primary email address on the provider account.",
        "You are responsible for safeguarding credentials and all actions performed under authenticated sessions.",
      ],
    },
    {
      title: "4. Credits, Stripe Billing, and Refunds",
      items: [
        "Verified accounts (ATIVO) receive a one-time US$ 2.00 welcome credit bonus upon email confirmation.",
        "In Photo Sequence mode, each frame transition costs US$ 3.49 USD shown transparently before execution; generation stays disabled whenever your balance cannot cover the project cost.",
        "Top-ups and subscriptions (Creator Pro and Studio Team) are processed via Stripe. Chargebacks or fraud may block accounts (BLOQUEADO) and revoke PRO entitlements.",
      ],
    },
    {
      title: "5. Intellectual Property and Acceptable Use",
      items: [
        "You retain full ownership of uploaded images and generated output worlds.",
        "You warrant lawful rights over uploaded media and agree not to upload executable polyglots, dangerous SVGs, or unauthorized third-party content.",
        "Unauthorized cross-tenant access (BOLA/BFLA), SSRF probes, or quota bypass attempts result in immediate account termination.",
      ],
    },
    {
      title: "6. Limitation of Liability and Governing Law",
      items: [
        "Generative AI models operate on a best-effort basis and may experience temporary subprocessor unavailability or latency adjustments.",
        "These Terms are governed by the laws of the Federative Republic of Brazil, without prejudice to mandatory consumer protection rights.",
      ],
    },
  ],
  privacySections: [
    {
      title: "1. Personal Data We Collect",
      items: [
        "Account Profile: name, email address (plus canonical form solely for anti-abuse deduplication), role, verification status, and optional OAuth avatar URL.",
        "Credentials & OTP: passwords are salted and hashed with scrypt; OTP codes are stored strictly as HMAC-SHA256 digests.",
        "Billing: Stripe customer and subscription identifiers. We never store full payment card numbers.",
      ],
    },
    {
      title: "2. Media Processing and Ephemeral Studio Drafts",
      items: [
        "Safe Upload Pipeline: uploaded photos undergo magic-byte validation, re-encoding, and automatic EXIF/GPS metadata stripping.",
        "Tenant Isolation: validated media uploaded via POST /api/upload and saved projects reside in tenant-scoped Cloudflare R2 paths with authenticated access control, deleted upon account erasure (DELETE /api/auth/me).",
        "Zero-Retention Drafts: unsaved sequence workspace state and local blob previews remain strictly in volatile tab memory (no localStorage/sessionStorage) and reset upon reload or tab closure.",
      ],
    },
    {
      title: "3. Technical Subprocessors",
      items: [
        "Core infrastructure partners: Stripe (billing), Brevo (transactional OTP delivery and bounce/spam suppression), Cloudflare R2 (media storage), and Google Gemini / Monid AI (on-demand synthesis).",
        "Product telemetry is scrubbed via pii-sanitizer prior to persistence.",
      ],
    },
    {
      title: "4. Cookies and Local Preferences",
      items: [
        "Essential Cookies: authjs.session-token, __Secure-authjs.session-token, next-auth.session-token, and __Secure-next-auth.session-token (HTTP-only session auth), plus oauth_state (anti-CSRF OAuth protection).",
        "Local Preferences: orbitflow_theme and orbitflow_locale store visual theme and language settings only.",
      ],
    },
    {
      title: "5. Automated Data Retention Windows",
      items: [
        "Expired or consumed OTP hashes: 24 hours.",
        "Processed queue events: 7 days • Pipeline logs: 14 days • Webhooks: 30 days • Email delivery logs: 60 days • Analytics events: 90 days.",
      ],
    },
    {
      title: "6. Your Rights (GDPR & LGPD)",
      items: [
        "Data Portability: export your profile, credits, projects, and events in JSON format via /api/auth/export.",
        "Right to Erasure: permanently erase your account, R2 media, projects, and active Stripe subscriptions via DELETE /api/auth/me.",
        "Privacy contact: admin_@orbitflow.space.",
      ],
    },
  ],
};

const ZH_CN_LEGAL: LegalDocumentBundle = {
  modalTitle: "法律条款与隐私声明 • Orbit Flow Space",
  modalSubtitle: "平台服务条款、GDPR/LGPD 隐私保护及数据安全准则。",
  termsTabLabel: "使用条款",
  privacyTabLabel: "隐私政策",
  lastUpdatedLabel: "最后更新",
  lastUpdatedDate: "2026年12月1日",
  contactLabel: "隐私与支持联系邮箱",
  contactEmail: "admin_@orbitflow.space",
  termsSections: [
    {
      title: "1. 条款接受与使用资格",
      items: [
        "注册、登录或使用 Orbit Flow Space (https://orbitflow.space) 即表示您同意本使用条款。",
        "用户须具有完全民事行为能力并提供已验证的真实电子邮箱，禁止使用一次性邮箱或重复别名套取欢迎点数。",
      ],
    },
    {
      title: "2. 服务内容与安全验证",
      items: [
        "本平台支持将图片序列（PNG/JPG/WebP，单张不超过 15 MB）及提示词生成 60 FPS 连续交互网页体验，并提供 <orbit-flow> 组件导出。",
        "邮箱注册账户初始状态为 PENDENTE，需在 15 分钟内通过 6 位 OTP 验证码激活（最多允许 5 次尝试）；Google 与 GitHub 登录要求已在第三方平台验证主邮箱。",
      ],
    },
    {
      title: "3. 点数计费与 Stripe 支付",
      items: [
        "完成邮箱激活（ATIVO）的账户可获得一次性 US$ 2.00 欢迎体验点数。",
        "照片序列模式中每次镜头过渡费用为 US$ 3.49 USD，系统在附件或删除照片时实时核算；余额不足时生成按钮将自动禁用。",
        "所有充值与订阅（Creator Pro / Studio Team）均通过 Stripe 安全处理。恶意拒付或欺诈行为将导致账户封禁（BLOQUEADO）并撤销 PRO 会员权益。",
      ],
    },
    {
      title: "4. 知识产权与合规使用",
      items: [
        "用户保留所上传图片及生成作品的完整权利，并保证素材来源合法。",
        "严禁上传恶意文件（如高危 SVG、多态脚本）、未授权第三方内容，或尝试跨租户越权访问（BOLA/BFLA）、配额绕过与 SSRF 探测，违规将立即封禁账户。",
      ],
    },
    {
      title: "5. 责任限制与适用法律",
      items: [
        "生成式 AI 模型按尽力而为原则运行，可能受第三方子处理商临时故障或延迟调整影响。",
        "本条款受巴西联邦共和国法律管辖，不影响用户所在地的强制性消费者保护权利。",
      ],
    },
  ],
  privacySections: [
    {
      title: "1. 我们收集的个人数据",
      items: [
        "账户信息：姓名、电子邮箱（及用于防滥用去重的规范化邮箱）、角色、验证状态及可选 OAuth 头像链接。",
        "凭据与 OTP：密码使用独立加盐的 scrypt 哈希存储，OTP 验证码仅保存 HMAC-SHA256 摘要，不保存明文。",
        "账单信息：Stripe 返回的客户与订阅标识符；我们绝不存储完整信用卡号。",
      ],
    },
    {
      title: "2. 媒体处理与 Studio 零留存草稿",
      items: [
        "安全上传管线：上传图片自动经过魔数校验、重新编码，并彻底剥离 EXIF/GPS 位置与设备隐私元数据。",
        "多租户隔离：通过 POST /api/upload 验证的媒体文件与已保存项目均隔离存储在 Cloudflare R2，受身份权限保护并在注销账户（DELETE /api/auth/me）时清理。",
        "零留存草稿：未开始的编辑草稿状态与本地预览仅保留在当前标签页易失内存中（绝不写入 localStorage 或 sessionStorage），刷新或关闭标签页即重置。",
      ],
    },
    {
      title: "3. 第三方子处理商",
      items: [
        "核心技术处理方包括 Stripe（支付）、Brevo（OTP 事务邮件及退信控制）、Cloudflare R2（媒体存储）及 Google Gemini / Monid AI（按需视觉合成）。",
        "产品遥测事件在持久化前均经过 pii-sanitizer 自动脱敏。",
      ],
    },
    {
      title: "4. Cookie 与本地偏好设置",
      items: [
        "必要 Cookie：authjs.session-token、__Secure-authjs.session-token、next-auth.session-token 与 __Secure-next-auth.session-token（HTTP-only 会话认证），以及 oauth_state（社交登录防 CSRF）。",
        "本地偏好：orbitflow_theme 与 orbitflow_locale 仅用于保存界面主题（浅色/深色）与语言选择。",
      ],
    },
    {
      title: "5. 自动数据保留与清理周期",
      items: [
        "过期或已使用 OTP 摘要：24 小时内自动清理。",
        "已处理队列事件（7天） • 管线技术日志（14天） • 已处理 Webhook（30天） • 邮件投递日志（60天） • 分析事件（90天）。",
      ],
    },
    {
      title: "6. 用户权利（GDPR / LGPD）",
      items: [
        "数据导出：通过 /api/auth/export 导出 JSON 格式完整个人数据。",
        "账号注销：通过 DELETE /api/auth/me 永久删除账户、项目、R2 存储文件并取消 Stripe 订阅。联系邮箱：admin_@orbitflow.space。",
      ],
    },
  ],
};

export function getLegalDocumentBundle(locale: LegalLocale): LegalDocumentBundle {
  if (locale === "en") return EN_LEGAL;
  if (locale === "zh-CN") return ZH_CN_LEGAL;
  return PT_BR_LEGAL;
}
