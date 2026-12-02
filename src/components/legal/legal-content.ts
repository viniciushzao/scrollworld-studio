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
  lastUpdatedDate: "02 de dezembro de 2026",
  contactLabel: "Contato e Encarregado de Dados (DPO)",
  contactEmail: "support_@orbitflow.space",
  termsSections: [
    {
      title: "1. Aceitação e Elegibilidade",
      items: [
        "Ao criar conta, acessar ou gerar experiências no Orbit Flow Space (https://orbitflow.space), você concorda integralmente com estes Termos de Uso.",
        "O uso requer capacidade civil legal e endereço de e-mail válido. Não permitimos contas descartáveis, cadastros duplicados para abuso de bônus ou automações abusivas.",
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
      title: "3. Cadastro, Verificação por Código e Login Social",
      items: [
        "Contas criadas por e-mail iniciam em modo pendente e exigem confirmação via código temporário de 6 dígitos enviado por e-mail (validade de 15 minutos e limite de 5 tentativas).",
        "O acesso via provedores sociais (Google ou GitHub) exige que o endereço de e-mail principal esteja verificado no respectivo provedor.",
        "Você é responsável pela confidencialidade da sua senha e por toda atividade realizada em sessões autenticadas.",
      ],
    },
    {
      title: "4. Créditos, Pagamentos via Stripe e Estornos",
      items: [
        "Após a ativação da conta, liberamos US$ 2,00 em créditos iniciais de boas-vindas, uma única vez por usuário verificado.",
        "No modo Sequência de Fotos do Studio, cada transição entre quadros possui custo transparente de US$ 3,49 USD exibido antes do disparo; a geração fica bloqueada quando o saldo é insuficiente.",
        "Recargas e assinaturas (Creator Pro e Studio Team) são processadas via Stripe. Estornos (chargebacks) ou violações graves de segurança podem suspender a conta e revogar benefícios PRO.",
      ],
    },
    {
      title: "5. Propriedade Intelectual e Uso Aceitável",
      items: [
        "Você mantém a titularidade sobre as imagens enviadas e sobre os mundos gerados para seus projetos comerciais ou pessoais.",
        "Você declara possuir direitos e licenças sobre todo conteúdo enviado e concorda em não enviar arquivos maliciosos, material ilegal ou conteúdo de terceiros sem autorização.",
        "Tentativas de acesso não autorizado a dados de terceiros, fraude de pagamento ou exploração automatizada resultam em bloqueio imediato.",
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
        "Cadastro e Perfil: nome, endereço de e-mail (e forma normalizada para prevenção de abuso de bônus), perfil de acesso, status de verificação e foto de avatar quando fornecida via login social.",
        "Credenciais e Verificação: senhas são protegidas com hash criptográfico forte e salt individual; códigos temporários de verificação são armazenados exclusivamente em formato criptográfico irreversível, nunca em texto puro.",
        "Pagamentos: identificadores de cliente, faturas e assinaturas retornados pelo Stripe. Nunca coletamos ou armazenamos números completos de cartão de crédito.",
      ],
    },
    {
      title: "2. Tratamento de Mídias, Armazenamento e Rascunhos Efêmeros",
      items: [
        "Upload Seguro: imagens enviadas passam por validação de integridade, reencodificação e remoção automática de metadados EXIF/GPS para proteger sua privacidade.",
        "Armazenamento Isolado por Conta: arquivos validados e projetos salvos ficam segregados por usuário em armazenamento em nuvem com controle de acesso autenticado, sendo excluídos quando você encerra sua conta.",
        "Rascunhos Efêmeros do Studio: o estado de edição da sequência não salva e as pré-visualizações locais permanecem apenas na memória volátil da aba do navegador e reiniciam do zero ao recarregar ou fechar a janela.",
      ],
    },
    {
      title: "3. Subprocessadores, Uso de IA e Transferência Internacional",
      items: [
        "Utilizamos subprocessadores estritamente necessários à operação: Stripe (pagamentos), Brevo (e-mails transacionais — União Europeia sob Decisão de Adequação Res. CD/ANPD nº 32/2026), provedor de armazenamento em nuvem e provedores de IA generativa (Google Gemini e Monid AI — EUA/Global sob Cláusulas-Padrão Contratuais da Res. CD/ANPD nº 19/2024).",
        "Compromisso de Não Treinamento em IA: as mídias e prompts enviados por meio de nossas integrações comerciais com Google Gemini e Monid AI são processados sob demanda apenas para gerar o seu projeto e não são utilizados para treinar modelos públicos de inteligência artificial.",
        "Eventos internos de telemetria passam por anonimização e mascaramento automático de identificadores pessoais antes da gravação.",
      ],
    },
    {
      title: "4. Cookies, Consentimento e Proteção de Menores (ECA Digital)",
      items: [
        "Cookies Essenciais: utilizamos cookies estritamente necessários (seguros, inacessíveis por scripts de página e com proteção anti-CSRF) para manter sua sessão autenticada e proteger o login social.",
        "Preferências e Ad-Tech: armazenamos localmente apenas suas preferências visuais de tema, idioma, decisão de consentimento e faixa etária aplicável. Scripts opcionais de análise ou publicidade só executam após consentimento explícito e são bloqueados para menores de 18 anos (Lei nº 15.211/2025, Arts. 22 e 26).",
      ],
    },
    {
      title: "5. Prazos de Retenção e Expurgo Automático",
      items: [
        "Códigos de verificação expirados ou utilizados: expurgados em 24 horas.",
        "Fila de eventos processados: 7 dias • Logs técnicos de processamento: 14 dias • Webhooks processados: 30 dias • Logs de entrega de e-mail: 60 dias • Eventos de análise: 90 dias • Denúncias de segurança e ECA Digital (Art. 27 § 2º / Marco Civil Art. 15): mínimo de 6 meses.",
      ],
    },
    {
      title: "6. Seus Direitos (LGPD Art. 18, Art. 20 e ECA Digital)",
      items: [
        "Portabilidade, Correção e Revisão: você pode solicitar a exportação de seus dados em JSON, atualizar informações de perfil e pedir revisão de decisões automatizadas diretamente pelos canais autenticados da plataforma ou pelo e-mail de privacidade.",
        "Exclusão, Revogação e Denúncias: você pode revogar consentimentos opcionais, solicitar a exclusão definitiva da conta e enviar denúncias de conteúdo abusivo envolvendo menores (Arts. 28–30 do ECA Digital).",
        "Para dúvidas de privacidade, exercício de direitos ou contato com o Encarregado (DPO), escreva para support_@orbitflow.space.",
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
  lastUpdatedDate: "December 2, 2026",
  contactLabel: "Privacy & DPO Contact",
  contactEmail: "support_@orbitflow.space",
  termsSections: [
    {
      title: "1. Acceptance and Eligibility",
      items: [
        "By creating an account, signing in, or generating worlds on Orbit Flow Space (https://orbitflow.space), you agree to these Terms of Service.",
        "You must hold legal capacity and provide a valid verified email address. Disposable domains, duplicate accounts for bonus abuse, and abusive automation are prohibited.",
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
      title: "3. Email Verification and Social Sign-In",
      items: [
        "Email signups start in a pending state and require confirmation via a 6-digit temporary verification code (15-minute expiration, max 5 failed attempts).",
        "Google and GitHub sign-in require a verified primary email address on the provider account.",
        "You are responsible for safeguarding credentials and all actions performed under authenticated sessions.",
      ],
    },
    {
      title: "4. Credits, Stripe Billing, and Refunds",
      items: [
        "Verified accounts receive a one-time US$ 2.00 welcome credit bonus upon email confirmation.",
        "In Photo Sequence mode, each frame transition costs US$ 3.49 USD shown transparently before execution; generation stays disabled whenever your balance cannot cover the project cost.",
        "Top-ups and subscriptions (Creator Pro and Studio Team) are processed via Stripe. Chargebacks or severe security violations may suspend accounts and revoke PRO entitlements.",
      ],
    },
    {
      title: "5. Intellectual Property and Acceptable Use",
      items: [
        "You retain full ownership of uploaded images and generated output worlds.",
        "You warrant lawful rights over uploaded media and agree not to upload malicious files, illegal material, or unauthorized third-party content.",
        "Unauthorized access to third-party data, payment fraud, or automated exploitation results in immediate account termination.",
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
        "Account Profile: name, email address (plus normalized form solely for anti-abuse deduplication), access role, verification status, and optional social avatar URL.",
        "Credentials & Verification: passwords are protected with strong salted cryptographic hashing; temporary verification codes are stored strictly as irreversible cryptographic digests, never in plaintext.",
        "Billing: Stripe customer and subscription identifiers. We never collect or store full payment card numbers.",
      ],
    },
    {
      title: "2. Media Processing, Storage, and Ephemeral Drafts",
      items: [
        "Safe Upload Pipeline: uploaded photos undergo integrity validation, re-encoding, and automatic EXIF/GPS metadata stripping to protect your privacy.",
        "Account-Isolated Storage: validated media and saved projects reside in tenant-segregated cloud storage with authenticated access control and are deleted upon account erasure.",
        "Ephemeral Workspace Drafts: unsaved sequence workspace state and local previews remain strictly in volatile browser tab memory and reset upon reload or tab closure.",
      ],
    },
    {
      title: "3. Subprocessors, AI Non-Training, and International Transfers",
      items: [
        "Core infrastructure partners: Stripe (billing), Brevo (transactional email delivery — EU adequacy under ANPD Res. 32/2026), cloud object storage, and generative AI providers (Google Gemini and Monid AI — US/Global under ANPD Res. 19/2024 Standard Contractual Clauses).",
        "AI Training Non-Use Guarantee: media and prompts sent through our commercial API integrations with Google Gemini and Monid AI are processed strictly on-demand to generate your project and are not used to train public AI models.",
        "Internal product telemetry undergoes automatic personal-identifier masking and anonymization before persistence.",
      ],
    },
    {
      title: "4. Cookies, Consent, and Minor Protection (ECA Digital)",
      items: [
        "Essential Cookies: strictly necessary HTTP-only and anti-CSRF cookies maintain authenticated sessions and protect social sign-in flows.",
        "Preferences & Ad-Tech Controls: local settings store only theme, language, optional consent choice, and applicable age band. Optional analytics or advertising scripts run only after explicit consent and are strictly blocked for users under 18 (Brazilian Law 15.211/2025, Arts. 22 & 26).",
      ],
    },
    {
      title: "5. Automated Data Retention Windows",
      items: [
        "Expired or consumed verification digests: purged within 24 hours.",
        "Processed queue events: 7 days • Pipeline technical logs: 14 days • Webhooks: 30 days • Email delivery logs: 60 days • Analytics events: 90 days • Safety & minor-protection reports: minimum 6 months.",
      ],
    },
    {
      title: "6. Your Rights (GDPR, LGPD & ECA Digital)",
      items: [
        "Portability, Correction & Review: you may request a JSON export of your personal data, update your profile details, and request human review of automated decisions through our authenticated account channels or privacy email.",
        "Erasure, Consent Revocation & Safety Reporting: you may revoke optional consent, permanently erase your account and stored media, and submit minor-safety content reports.",
        "Privacy & DPO contact: support_@orbitflow.space.",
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
  lastUpdatedDate: "2026年12月2日",
  contactLabel: "隐私与数据保护官 (DPO) 联系邮箱",
  contactEmail: "support_@orbitflow.space",
  termsSections: [
    {
      title: "1. 条款接受与使用资格",
      items: [
        "注册、登录或使用 Orbit Flow Space (https://orbitflow.space) 即表示您同意本使用条款。",
        "用户须具有完全民事行为能力并提供已验证的真实电子邮箱，禁止使用一次性邮箱或重复注册套取欢迎点数。",
      ],
    },
    {
      title: "2. 服务内容与安全验证",
      items: [
        "本平台支持将图片序列（PNG/JPG/WebP，单张不超过 15 MB）及提示词生成 60 FPS 连续交互网页体验，并提供 <orbit-flow> 组件导出。",
        "邮箱注册账户初始处于待激活状态，需在 15 分钟内通过 6 位临时验证码确认（最多允许 5 次尝试）；Google 与 GitHub 登录要求已在第三方平台验证主邮箱。",
      ],
    },
    {
      title: "3. 点数计费与 Stripe 支付",
      items: [
        "完成邮箱激活的账户可获得一次性 US$ 2.00 欢迎体验点数。",
        "照片序列模式中每次镜头过渡费用为 US$ 3.49 USD，系统在添加或删除照片时实时核算；余额不足时生成按钮将自动禁用。",
        "所有充值与订阅（Creator Pro / Studio Team）均通过 Stripe 安全处理。恶意拒付或严重安全违规将导致账户封禁并撤销 PRO 会员权益。",
      ],
    },
    {
      title: "4. 知识产权与合规使用",
      items: [
        "用户保留所上传图片及生成作品的完整权利，并保证素材来源合法。",
        "严禁上传恶意文件、非法内容或未授权第三方素材，禁止尝试越权访问他人数据、支付欺诈或自动化恶意探测，违规将立即封禁账户。",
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
        "账户信息：姓名、电子邮箱（及用于防滥用去重的规范化邮箱）、访问权限、验证状态及可选社交头像链接。",
        "凭据与验证：密码采用强加盐加密哈希存储；临时验证码仅以不可逆加密摘要形式保存，绝不存储明文。",
        "账单信息：Stripe 返回的客户与订阅标识符；我们绝不存储完整信用卡号。",
      ],
    },
    {
      title: "2. 媒体处理、项目存储与临时草稿",
      items: [
        "安全上传管线：上传图片自动经过完整性校验、重新编码，并彻底剥离 EXIF/GPS 位置与设备隐私元数据。",
        "账户隔离存储：通过验证的媒体文件与已保存项目均按用户隔离存储在受身份权限保护的云存储中，并在您注销账户时彻底删除。",
        "临时工作区草稿：未保存的序列编辑草稿与本地预览仅保留在当前浏览器标签页的易失内存中，刷新或关闭标签页即重置。",
      ],
    },
    {
      title: "3. 第三方子处理商、AI 不用于训练承诺与跨境传输",
      items: [
        "核心基础设施合作方包括 Stripe（支付）、Brevo（事务邮件 — 依据 ANPD 第 32/2026 号决议欧盟充分性认定）、云对象存储服务商及生成式 AI 服务商（Google Gemini 与 Monid AI — 依据 ANPD 第 19/2024 号决议标准合同条款）。",
        "AI 模型不用于训练承诺：通过商业 API 发送至 Google Gemini 与 Monid AI 的媒体素材和提示词仅用于按需生成您的项目，绝不用于训练公共人工智能模型。",
        "产品内部遥测事件在持久化前均自动进行个人身份标识脱敏与匿名化处理。",
      ],
    },
    {
      title: "4. Cookie、同意管理与未成年人保护 (ECA Digital)",
      items: [
        "必要 Cookie：仅使用维持登录会话与防跨站请求伪造（anti-CSRF）所需的 HTTP-only 安全 Cookie。",
        "偏好设置与广告控制：本地仅保存界面主题、语言、可选同意状态及适用年龄段。可选分析或广告脚本仅在明确同意后启用，并对未满 18 周岁用户严格屏蔽（巴西第 15.211/2025 号法律第 22 与 26 条）。",
      ],
    },
    {
      title: "5. 自动数据保留与清理周期",
      items: [
        "过期或已使用验证摘要：24 小时内自动清理。",
        "已处理队列事件（7天） • 管线技术日志（14天） • 已处理 Webhook（30天） • 邮件投递日志（60天） • 分析事件（90天） • 安全与未成年人保护举报记录（至少 6 个月）。",
      ],
    },
    {
      title: "6. 用户权利（GDPR / LGPD / ECA Digital）",
      items: [
        "数据导出、更正与人工复核：您可通过平台已认证账户功能或隐私邮箱申请导出 JSON 格式个人数据、更新个人资料或申请自动化决策人工复核。",
        "撤回同意、账号注销与安全举报：您可随时撤回可选同意、永久删除账户及存储媒体，并提交涉未成年人违规内容举报。联系邮箱：support_@orbitflow.space。",
      ],
    },
  ],
};

export function getLegalDocumentBundle(locale: LegalLocale): LegalDocumentBundle {
  if (locale === "en") return EN_LEGAL;
  if (locale === "zh-CN") return ZH_CN_LEGAL;
  return PT_BR_LEGAL;
}
