import assert from "node:assert";
import { PublicContactScraper } from "../local-agent-server/src/public-contact-scraper";

async function testContactScraper() {
  console.log("Iniciando teste do PublicContactScraper...");

  const scraper = new PublicContactScraper();

  // Test 1: Real domain scrape
  console.log("Testando raspagem no domínio nordgreen.com...");
  const result = await scraper.scrapeStore("nordgreen.com");

  console.log("Resultado obtido:", {
    domain: result.domain,
    sourceUrl: result.sourceUrl,
    contactEmails: result.contactEmails,
    pagesVisited: result.detectedPagesVisited,
  });

  assert.strictEqual(result.domain, "nordgreen.com", "Domínio deve ser extraído corretamente");
  assert.ok(result.contactEmails.length > 0, "Deve encontrar ao menos um e-mail público");
  assert.ok(
    result.contactEmails.some((email) => email.includes("@nordgreen.com")),
    "Deve conter o e-mail oficial da marca"
  );

  console.log("✅ Teste do PublicContactScraper passou com sucesso!");
}

testContactScraper().catch((err) => {
  console.error("❌ Falha no teste:", err);
  process.exit(1);
});
