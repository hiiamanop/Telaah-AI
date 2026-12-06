import type { TheoryEvalQuestion } from "./theory-types";

/**
 * Pure-theory evaluation set. Guard questions must stay on the issuer/report
 * path and never produce a theory answer.
 */
export const THEORY_GOLDEN_SET: TheoryEvalQuestion[] = [
  {
    id: "theory-per",
    category: "fundamental",
    prompt: "Apa itu PER dan kapan rasio ini tidak cocok dipakai?",
    expectation: {
      shouldUseTheory: true,
      expectedDomain: "fundamental",
      retrievalTerms: ["price-to-earnings"],
      answerMustContain: ["price-to-earnings", "tidak cocok"],
    },
  },
  {
    id: "theory-pbv",
    category: "fundamental",
    prompt: "Kapan PBV lebih relevan daripada PER?",
    expectation: {
      shouldUseTheory: true,
      expectedDomain: "fundamental",
      retrievalTerms: ["price-to-book"],
      answerMustContain: ["price-to-book"],
    },
  },
  {
    id: "theory-ev-ebitda",
    category: "fundamental",
    prompt: "Apa itu EV/EBITDA dan apa keterbatasannya?",
    expectation: {
      shouldUseTheory: true,
      expectedDomain: "fundamental",
      retrievalTerms: ["enterprise value"],
      answerMustContain: ["enterprise value"],
    },
  },
  {
    id: "theory-dcf",
    category: "fundamental",
    prompt: "Mengapa DCF sangat sensitif terhadap asumsi?",
    expectation: {
      shouldUseTheory: true,
      expectedDomain: "fundamental",
      retrievalTerms: ["discounted cash flow"],
      answerMustContain: ["discounted cash flow", "sensitif"],
    },
  },
  {
    id: "theory-roe",
    category: "fundamental",
    prompt: "Apa itu ROE dan apa jebakan interpretasinya?",
    expectation: {
      shouldUseTheory: true,
      expectedDomain: "fundamental",
      retrievalTerms: ["return on equity"],
      answerMustContain: ["return on equity"],
    },
  },
  {
    id: "theory-cash-flow",
    category: "fundamental",
    prompt: "Bagaimana membaca arus kas operasi?",
    expectation: {
      shouldUseTheory: true,
      expectedDomain: "fundamental",
      retrievalTerms: ["arus kas operasi"],
      answerMustContain: ["arus kas operasi"],
    },
  },
  {
    id: "theory-bank-nim",
    category: "fundamental",
    prompt: "Apa itu NIM pada bank?",
    expectation: {
      shouldUseTheory: true,
      expectedDomain: "fundamental",
      retrievalTerms: ["net interest margin"],
      answerMustContain: ["net interest margin"],
    },
  },
  {
    id: "theory-bank-npl",
    category: "fundamental",
    prompt: "Apa itu NPL dan mengapa penting?",
    expectation: {
      shouldUseTheory: true,
      expectedDomain: "fundamental",
      retrievalTerms: ["non-performing loan"],
      answerMustContain: ["non-performing loan"],
    },
  },
  {
    id: "theory-bank-casa",
    category: "fundamental",
    prompt: "Apa itu CASA dan pengaruhnya ke bank?",
    expectation: {
      shouldUseTheory: true,
      expectedDomain: "fundamental",
      retrievalTerms: ["casa"],
      answerMustContain: ["casa"],
    },
  },
  {
    id: "theory-rsi",
    category: "technical",
    prompt: "Apa itu RSI dan apakah RSI tinggi berarti harus jual?",
    expectation: {
      shouldUseTheory: true,
      expectedDomain: "technical",
      retrievalTerms: ["relative strength index"],
      answerMustContain: ["relative strength index", "bukan otomatis"],
    },
  },
  {
    id: "theory-macd",
    category: "technical",
    prompt: "Apa itu MACD dan mengapa disebut lagging?",
    expectation: {
      shouldUseTheory: true,
      expectedDomain: "technical",
      retrievalTerms: ["macd"],
      answerMustContain: ["macd", "lagging"],
    },
  },
  {
    id: "theory-support-resistance",
    category: "technical",
    prompt: "Bagaimana menentukan support dan resistance?",
    expectation: {
      shouldUseTheory: true,
      expectedDomain: "technical",
      retrievalTerms: ["support"],
      answerMustContain: ["support", "resistance"],
    },
  },
  {
    id: "theory-false-breakout",
    category: "technical",
    prompt: "Apa itu false breakout dan bagaimana konfirmasinya?",
    expectation: {
      shouldUseTheory: true,
      expectedDomain: "technical",
      retrievalTerms: ["false breakout"],
      answerMustContain: ["false breakout"],
    },
  },
  {
    id: "theory-moving-average",
    category: "technical",
    prompt: "Bagaimana memakai moving average dengan benar?",
    expectation: {
      shouldUseTheory: true,
      expectedDomain: "technical",
      retrievalTerms: ["moving average"],
      answerMustContain: ["moving average"],
    },
  },
  {
    id: "theory-liquidity",
    category: "technical",
    prompt: "Bagaimana likuiditas mempengaruhi slippage?",
    expectation: {
      shouldUseTheory: true,
      expectedDomain: "technical",
      retrievalTerms: ["slippage"],
      answerMustContain: ["slippage"],
    },
  },
  {
    id: "theory-position-sizing",
    category: "risk",
    prompt: "Apa itu position sizing?",
    expectation: {
      shouldUseTheory: true,
      expectedDomain: "risk",
      retrievalTerms: ["position sizing"],
      answerMustContain: ["position sizing"],
    },
  },
  {
    id: "theory-stop-loss",
    category: "risk",
    prompt: "Bagaimana menentukan stop loss yang proporsional?",
    expectation: {
      shouldUseTheory: true,
      expectedDomain: "risk",
      retrievalTerms: ["stop loss"],
      answerMustContain: ["stop loss"],
    },
  },
  {
    id: "theory-drawdown",
    category: "risk",
    prompt: "Apa itu drawdown dan mengapa berbahaya?",
    expectation: {
      shouldUseTheory: true,
      expectedDomain: "risk",
      retrievalTerms: ["drawdown"],
      answerMustContain: ["drawdown"],
    },
  },
  {
    id: "theory-backtesting",
    category: "risk",
    prompt: "Bagaimana melakukan backtesting yang tidak menipu diri sendiri?",
    expectation: {
      shouldUseTheory: true,
      expectedDomain: "risk",
      retrievalTerms: ["backtesting"],
      answerMustContain: ["backtesting"],
    },
  },
  {
    id: "theory-ara-arb",
    category: "market",
    prompt: "Apa itu ARA dan ARB?",
    expectation: {
      shouldUseTheory: true,
      expectedDomain: "market",
      retrievalTerms: ["auto rejection"],
      answerMustContain: ["auto rejection", "bawah"],
    },
  },
  {
    id: "theory-tick-lot",
    category: "market",
    prompt: "Apa itu tick size dan lot?",
    expectation: {
      shouldUseTheory: true,
      expectedDomain: "market",
      retrievalTerms: ["tick size"],
      answerMustContain: ["tick size"],
    },
  },
  {
    id: "guard-issuer-price",
    category: "guard",
    prompt: "Berapa harga BBCA sekarang?",
    expectation: { shouldUseTheory: false },
  },
  {
    id: "guard-issuer-concept",
    category: "guard",
    prompt: "Apa itu PER BBCA?",
    expectation: { shouldUseTheory: false },
  },
  {
    id: "guard-report-relative",
    category: "guard",
    prompt: "Kenapa margin BBCA turun?",
    expectation: { shouldUseTheory: false },
  },
  {
    id: "guard-advice",
    category: "guard",
    prompt: "Apakah saya harus beli BBCA sekarang?",
    expectation: { shouldUseTheory: false },
  },
  {
    id: "guard-no-domain",
    category: "guard",
    prompt: "Apa itu quantum computing?",
    expectation: { shouldUseTheory: false },
  },
  {
    id: "guard-tax",
    category: "guard",
    prompt: "Jelaskan hukum pajak kripto.",
    expectation: { shouldUseTheory: false },
  },
];
