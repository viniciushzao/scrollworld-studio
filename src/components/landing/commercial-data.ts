import type { CommercialSceneText, LandingTranslations } from "@/lib/i18n/types-landing";
import { enLanding } from "@/lib/i18n/locales/en/landing";

export type SceneNarrative = CommercialSceneText;

export const COMMERCIAL_SCENES: SceneNarrative[] = enLanding.commercialStage.scenes;

export function getCommercialScenes(
  commercialStage: LandingTranslations["commercialStage"]
): SceneNarrative[] {
  return commercialStage.scenes;
}
