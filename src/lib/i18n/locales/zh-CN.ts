import type { TranslationDictionary } from "../types";
import { zhCNCommon } from "./zh-CN/common";
import { zhCNLanding } from "./zh-CN/landing";
import { zhCNStudio } from "./zh-CN/studio";
import { zhCNDashboardAdmin } from "./zh-CN/dashboard-admin";

export const zhCN: TranslationDictionary = {
  ...zhCNCommon,
  ...zhCNLanding,
  ...zhCNStudio,
  ...zhCNDashboardAdmin,
};

export default zhCN;
