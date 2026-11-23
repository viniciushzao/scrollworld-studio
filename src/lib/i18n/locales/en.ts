import type { TranslationDictionary } from "../types";
import { enCommon } from "./en/common";
import { enLanding } from "./en/landing";
import { enStudio } from "./en/studio";
import { enDashboardAdmin } from "./en/dashboard-admin";

export const en: TranslationDictionary = {
  ...enCommon,
  ...enLanding,
  ...enStudio,
  ...enDashboardAdmin,
};

export default en;
