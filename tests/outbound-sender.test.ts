import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  DEFAULT_INTERVAL_MINUTES,
  DEFAULT_SENDER_EMAIL,
  OutboundLead,
  isEligibleForSend,
  sendNextLead,
} from "../local-agent-server/outbound-sender";

test("outbound-sender defaults to commercial@orbitflow.space and 17 minutes", () => {
  assert.equal(DEFAULT_SENDER_EMAIL, "commercial@orbitflow.space");
  assert.equal(DEFAULT_INTERVAL_MINUTES, 17);
});

test("isEligibleForSend accepts valid PENDENTE_ENVIO lead and rejects ENVIADO", () => {
  const validLead: OutboundLead = {
    tipo: "AGENCIA_PARCEIRA",
    nomeEmpresa: "Acme Studio",
    paisMercado: "EUA (EN)",
    nichoSegmento: "Web Design",
    dominioSite: "acmestudio.com",
    emailContato: "hello@acmestudio.com",
    decisorResponsavel: "Equipe Acme",
    cargoDecisor: "Direção",
    scoreFit: 92,
    statusFunil: "PENDENTE_ENVIO",
    evidenciaPublica: "Verified HTTP 200",
    assuntoProposta: "interactive pages for clients",
    corpoProposta:
      "Hi team, your web design work for growing brands stands out cleanly. Adding interactive 3D scroll sequences keeps visitors engaged longer before they convert. Take a look at https://orbitflow.space and imagine your clients launching with that. Open to a brief chat?",
    fonteInvestigacao: "HTML HTTP 200",
  };

  assert.equal(isEligibleForSend(validLead), true);
  assert.equal(
    isEligibleForSend({ ...validLead, statusFunil: "ENVIADO" }),
    false
  );
});

test("sendNextLead dryRun logs without mutating PENDENTE_ENVIO", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "orbitflow-send-"));
  const dbPath = path.join(tmpDir, "leads.json");
  const logPath = path.join(tmpDir, "sent.jsonl");

  const lead: OutboundLead = {
    tipo: "AGENCIA_PARCEIRA",
    nomeEmpresa: "Test Agency",
    paisMercado: "Brasil (PT)",
    nichoSegmento: "Marketing Digital",
    dominioSite: "testagency.com.br",
    emailContato: "contato@testagency.com.br",
    decisorResponsavel: "Equipe Test",
    cargoDecisor: "Direção",
    scoreFit: 90,
    statusFunil: "PENDENTE_ENVIO",
    evidenciaPublica: "Verified HTTP 200",
    assuntoProposta: "paginas interativas para clientes",
    corpoProposta:
      "Oi time, vimos o trabalho de vocês com criação de sites e campanhas digitais. Páginas com rolagem interativa em 3D aumentam a retenção do visitante logo nos primeiros segundos. Dê uma olhada em https://orbitflow.space e imagine entregar isso aos clientes. Faz sentido conversarmos?",
    fonteInvestigacao: "HTML HTTP 200",
  };

  fs.writeFileSync(dbPath, JSON.stringify([lead]), "utf8");
  const res = await sendNextLead({ dryRun: true, dbPath, logPath });

  assert.equal(res.sent, true);
  assert.equal(res.lead?.emailContato, "contato@testagency.com.br");

  const saved = JSON.parse(fs.readFileSync(dbPath, "utf8")) as OutboundLead[];
  assert.equal(saved[0].statusFunil, "PENDENTE_ENVIO");
  assert.equal(fs.existsSync(logPath), true);

  fs.rmSync(tmpDir, { recursive: true, force: true });
});
