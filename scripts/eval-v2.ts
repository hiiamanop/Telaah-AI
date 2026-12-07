import { analyzeRequestSchema, qaRequestSchema } from "../src/lib/security/api-schemas";
import { extractValidTickers } from "../src/lib/agent/chat-router";
import { verifyGrounding } from "../src/lib/agent/grounding";
import { isPrivateIp } from "../src/lib/security/safe-fetch";

interface Check {
  name: string;
  run: () => boolean;
}

const checks: Check[] = [
  {
    name: "ticker: uppercase PTBA",
    run: () => extractValidTickers("Analisis PTBA").includes("PTBA"),
  },
  {
    name: "ticker: lowercase ptba",
    run: () => extractValidTickers("saya lihat ptba naik").includes("PTBA"),
  },
  {
    name: "ticker: tagged saham ptba",
    run: () => extractValidTickers("saham ptba").includes("PTBA"),
  },
  {
    name: "ticker: reject unknown ZZZZ",
    run: () => extractValidTickers("Analisis ZZZZ").length === 0,
  },
  {
    name: "schema: analyze requires prompt or image",
    run: () => !analyzeRequestSchema.safeParse({}).success,
  },
  {
    name: "schema: analyze accepts prompt",
    run: () => analyzeRequestSchema.safeParse({ prompt: "Analisis BBCA" }).success,
  },
  {
    name: "schema: QA requires reportId",
    run: () => !qaRequestSchema.safeParse({ question: "Apa risikonya?" }).success,
  },
  {
    name: "grounding: ungrounded number is flagged",
    run: () => {
      const result = verifyGrounding({
        answer: "Laba Rp 9,99 T.",
        contextText: JSON.stringify({ netIncome: 1_760_000_000_000 }),
        knownEvidenceIds: ["ev_fin_01"],
      });
      return result.ungroundedNumbers.length > 0;
    },
  },
  {
    name: "grounding: cited unknown id is flagged",
    run: () => {
      const result = verifyGrounding({
        answer: "Laba Rp 1,76 T.",
        contextText: JSON.stringify({ netIncome: 1_760_000_000_000 }),
        knownEvidenceIds: ["ev_fin_01"],
        citedEvidenceIds: ["ev_missing"],
      });
      return result.invalidEvidenceIds.includes("ev_missing");
    },
  },
  {
    name: "security: private SSRF addresses blocked",
    run: () =>
      isPrivateIp("127.0.0.1") &&
      isPrivateIp("169.254.169.254") &&
      !isPrivateIp("8.8.8.8"),
  },
];

let failed = 0;
for (const check of checks) {
  let ok = false;
  try {
    ok = check.run();
  } catch {
    ok = false;
  }
  console.log(`${ok ? "PASS" : "FAIL"} ${check.name}`);
  if (!ok) failed += 1;
}

console.log(`\n${checks.length - failed}/${checks.length} checks passed.`);
process.exit(failed > 0 ? 1 : 0);
