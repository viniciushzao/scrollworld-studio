export interface NamedDescItem {
  name: string;
  desc: string;
}

export interface LabelDescItem {
  label: string;
  desc: string;
}

export interface TitleDescItem {
  title: string;
  desc: string;
}

export interface TitleValueSubItem {
  value: string;
  label: string;
  sub: string;
}

export interface ComparisonRowText {
  criteria: string;
  sw: string;
  other: string;
}

export interface CommonTranslations {
  theme: {
    light: string;
    dark: string;
    system: string;
    shortAuto: string;
    shortLight: string;
    shortDark: string;
    toggleLabel: string;
    selectLabel: string;
    switchToLight: string;
    switchToDark: string;
  };
  nav: {
    overview: string;
    studioIde: string;
    liveShowcase: string;
    docs: string;
    launchStudio: string;
    engineTag: string;
    signIn: string;
    signOut: string;
    account: string;
    signUp: string;
    pricing: string;
    language: string;
    dashboard: string;
    admin: string;
    navigationMenu: string;
    adminPanel: string;
    plansAndTopups: string;
    billingPortal: string;
    signingOut: string;
    userMenu: string;
    adminRootBadge: string;
    creatorLicenseBadge: string;
    s26Brand: string;
  };
  footer: {
    tagline: string;
    sub: string;
  };
  auth: {
    title: string;
    subtitle: string;
    backToHome: string;
    quickDemoTitle: string;
    quickDemoBadge: string;
    creatorDesc: string;
    adminDesc: string;
    orWithEmail: string;
    passwordTab: string;
    magicLinkTab: string;
    emailLabel: string;
    emailPlaceholder: string;
    passwordLabel: string;
    passwordPlaceholder: string;
    passwordHint: string;
    signInStudio: string;
    sendMagicLink: string;
    magicLinkPrepared: string;
    magicLinkDevHint: string;
    magicLinkEnterNow: string;
    termsNoticeStart: string;
    terms: string;
    andText: string;
    privacy: string;
    loadingPortal: string;
    registerTitle: string;
    registerSubtitle: string;
    nameLabel: string;
    namePlaceholder: string;
    confirmPasswordLabel: string;
    confirmPasswordPlaceholder: string;
    termsAcceptCheckbox: string;
    termsAcceptPrefix: string;
    termsAcceptAnd: string;
    termsAcceptSuffix: string;
    signUpButton: string;
    alreadyHaveAccount: string;
    signInLink: string;
    dontHaveAccount: string;
    createAccountFree: string;
    welcomeBonusBadge: string;
    passwordStrengthWeak: string;
    passwordStrengthMedium: string;
    passwordStrengthStrong: string;
    passwordRuleLength: string;
    passwordRuleLetters: string;
    passwordRuleNumbers: string;
    emailExistsError: string;
    verifyEmail: string;
    showPassword: string;
    hidePassword: string;
    showConfirmPassword: string;
    hideConfirmPassword: string;
    passwordMatch: {
      matched: string;
      mismatch: string;
    };
    validationErrors: {
      missingEmailOrPassword: string;
      invalidCredentials: string;
      connectionError: string;
      missingName: string;
      missingEmail: string;
      passwordMinLength: string;
      passwordRequirements: string;
      passwordMismatch: string;
      termsRequired: string;
      registerFailed: string;
    };
    oauthErrors: {
      defaultProvider: string;
      notConfigured: string;
      accessDenied: string;
      stateMismatch: string;
      callbackFailed: string;
      credentialsSignin: string;
      demoDisabled: string;
      magicLinkDisabled: string;
      genericError: string;
    };
  };
  verifyEmail: {
    loadingState: string;
    bonusBadge: string;
    title: string;
    subtitle: string;
    successTitle: string;
    successMessage: string;
    redirecting: string;
    emailLabel: string;
    emailPlaceholder: string;
    remainingAttempts: string;
    codeLabel: string;
    validityLabel: string;
    digitAriaLabel: string;
    validatingButton: string;
    submitButton: string;
    didNotReceive: string;
    resendIn: string;
    resendButton: string;
    backToLogin: string;
    errors: {
      missingEmailToVerify: string;
      invalidCodeFormat: string;
      invalidOrExpired: string;
      connectionError: string;
      missingEmailToResend: string;
      resendFailed: string;
      resendSuccess: string;
      resendConnectionError: string;
    };
  };
}
