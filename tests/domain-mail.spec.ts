import assert from "node:assert/strict";
import type { DomainMailboxDTO, MailSuppressionDTO } from "../src/types/domain-mail.types";

async function runDomainMailTests(): Promise<void> {
  const mailbox: DomainMailboxDTO = {
    id: "mbx_commercial",
    localPart: "commercial",
    address: "commercial@orbitflow.space",
    displayName: "OrbitFlow Commercial",
    isActive: true,
    isCatchAll: false,
    createdAtIso: new Date().toISOString(),
  };

  const suppression: MailSuppressionDTO = {
    id: "sup_1",
    email: "blocked@example.com",
    reason: "OPTED_OUT",
    source: "unsubscribe_link",
    createdAtIso: new Date().toISOString(),
  };

  assert.equal(mailbox.address, "commercial@orbitflow.space");
  assert.equal(suppression.reason, "OPTED_OUT");
  console.log("PASS: domain-mail initial contract check");
}

void runDomainMailTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
