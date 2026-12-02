/**
 * Studio Photo Sequence Cost & Credit Gate Helper
 *
 * Computes real-time connector pricing ($3.49 per photo transition) using
 * exact integer cents so adding/removing photos immediately enables or disables
 * the "Generate World" button without navigating away or discarding photos.
 */

export const CONNECTOR_UNIT_COST_USD = 3.49;

export interface StudioCreditGateInput {
  photoCount: number;
  userCredits: number;
  creditsLoaded: boolean;
  isUploading: boolean;
  isGenerating: boolean;
}

export interface StudioCreditGateState {
  photoCount: number;
  connectorsCount: number;
  estimatedCost: number;
  hasSufficientCredits: boolean;
  canGenerate: boolean;
}

export function evaluateStudioGenerationGate(
  input: StudioCreditGateInput
): StudioCreditGateState {
  const safePhotoCount = Math.max(0, Math.floor(input.photoCount));
  const connectorsCount = Math.max(0, safePhotoCount - 1);
  const estimatedCost =
    safePhotoCount >= 2
      ? Number((connectorsCount * CONNECTOR_UNIT_COST_USD).toFixed(2))
      : 0.0;

  const balanceCents = Math.round(Math.max(0, input.userCredits) * 100);
  const costCents = Math.round(estimatedCost * 100);
  const hasSufficientCredits = !input.creditsLoaded || balanceCents >= costCents;

  const canGenerate =
    safePhotoCount >= 2 &&
    !input.isUploading &&
    !input.isGenerating &&
    input.creditsLoaded &&
    balanceCents >= costCents;

  return {
    photoCount: safePhotoCount,
    connectorsCount,
    estimatedCost,
    hasSufficientCredits,
    canGenerate,
  };
}
