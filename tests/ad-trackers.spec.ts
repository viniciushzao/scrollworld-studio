/**
 * Ad Platforms Telemetry & Conversion Test Suite
 */

import {
  trackMetaPixel,
  trackGoogleTag,
  trackPaidAdConversion,
} from "../src/lib/analytics/ad-trackers";
import assert from "node:assert/strict";

async function runTests() {
  console.log("==================================================");
  console.log("🚀 TESTING AD PLATFORMS TELEMETRY (META & GOOGLE)");
  console.log("==================================================");

  // [1] Test graceful fallback when window is not defined or fbq/gtag are missing
  console.log("\n[1] Testing SSR & Missing Tracker Resilience...");
  assert.doesNotThrow(() => {
    trackMetaPixel("CompleteRegistration", { value: 2.0 });
    trackGoogleTag("sign_up", { value: 2.0 });
    trackPaidAdConversion("CompleteRegistration", { value: 2.0 });
  });
  console.log("  ✅ PASS: No errors thrown when trackers are uninitialized");

  // [2] Mock window with fbq and gtag
  const metaCalls: Array<{ action: string; event: string; params: any }> = [];
  const googleCalls: Array<{ command: string; action: string; params: any }> = [];

  (globalThis as any).window = {
    fbq: (action: string, event: string, params: any) => {
      metaCalls.push({ action, event, params });
    },
    gtag: (command: string, action: string, params: any) => {
      googleCalls.push({ command, action, params });
    },
  };

  // [3] Test CompleteRegistration mapping
  console.log("\n[2] Testing CompleteRegistration Mapping...");
  trackPaidAdConversion("CompleteRegistration", { value: 2.0 });

  assert.equal(metaCalls.length, 1);
  assert.equal(metaCalls[0].action, "track");
  assert.equal(metaCalls[0].event, "CompleteRegistration");
  assert.equal(metaCalls[0].params.value, 2.0);
  assert.equal(metaCalls[0].params.currency, "USD");

  assert.equal(googleCalls.length, 1);
  assert.equal(googleCalls[0].command, "event");
  assert.equal(googleCalls[0].action, "sign_up");
  assert.equal(googleCalls[0].params.value, 2.0);
  console.log("  ✅ PASS: CompleteRegistration correctly maps to Meta fbq and Google sign_up");

  // [4] Test InitiateCheckout mapping
  console.log("\n[3] Testing InitiateCheckout Mapping...");
  trackPaidAdConversion("InitiateCheckout", {
    plan_id: "creator-pro",
    value: 29,
  });

  assert.equal(metaCalls.length, 2);
  assert.equal(metaCalls[1].action, "track");
  assert.equal(metaCalls[1].event, "InitiateCheckout");
  assert.equal(metaCalls[1].params.value, 29);

  assert.equal(googleCalls.length, 2);
  assert.equal(googleCalls[1].action, "begin_checkout");
  assert.equal(googleCalls[1].params.value, 29);
  console.log("  ✅ PASS: InitiateCheckout correctly maps to Meta fbq and Google begin_checkout");

  // [5] Test Purchase mapping
  console.log("\n[4] Testing Purchase Mapping...");
  trackPaidAdConversion("Purchase", {
    plan_id: "creator-pro",
    value: 29,
    transaction_id: "tx_12345",
  });

  assert.equal(metaCalls.length, 3);
  assert.equal(metaCalls[2].action, "track");
  assert.equal(metaCalls[2].event, "Purchase");
  assert.equal(metaCalls[2].params.transaction_id, "tx_12345");

  assert.equal(googleCalls.length, 3);
  assert.equal(googleCalls[2].action, "purchase");
  assert.equal(googleCalls[2].params.transaction_id, "tx_12345");
  console.log("  ✅ PASS: Purchase correctly maps to Meta fbq and Google purchase");

  // [6] Test ViewContent mapping
  console.log("\n[5] Testing ViewContent Mapping...");
  trackPaidAdConversion("ViewContent", { content_name: "Pricing Section" });

  assert.equal(metaCalls.length, 4);
  assert.equal(metaCalls[3].event, "ViewContent");

  assert.equal(googleCalls.length, 4);
  assert.equal(googleCalls[3].action, "view_item_list");
  console.log("  ✅ PASS: ViewContent correctly maps to Meta fbq and Google view_item_list");

  console.log("\n==================================================");
  console.log("🎯 ALL AD PLATFORMS TESTS PASSED: 5/5 PASSED");
  console.log("==================================================");
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
