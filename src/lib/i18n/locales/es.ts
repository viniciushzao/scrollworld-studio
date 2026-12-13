import type { TranslationDictionary } from "../types";
import { esCommon } from "./es/common";
import { esLanding } from "./es/landing";
import { esStudio } from "./es/studio";
import { esDashboardAdmin } from "./es/dashboard-admin";

export const es: TranslationDictionary = {
  ...esCommon,
  ...esLanding,
  ...esStudio,
  ...esDashboardAdmin,
};

export default es;
