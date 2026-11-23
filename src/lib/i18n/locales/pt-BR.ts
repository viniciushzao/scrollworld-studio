import type { TranslationDictionary } from "../types";
import { ptBRCommon } from "./pt-BR/common";
import { ptBRLanding } from "./pt-BR/landing";
import { ptBRStudio } from "./pt-BR/studio";
import { ptBRDashboardAdmin } from "./pt-BR/dashboard-admin";

export const ptBR: TranslationDictionary = {
  ...ptBRCommon,
  ...ptBRLanding,
  ...ptBRStudio,
  ...ptBRDashboardAdmin,
};

export default ptBR;
