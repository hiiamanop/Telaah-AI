import { z } from "zod";

export const MAX_IMAGE_CHARS = 2_500_000;
export const MAX_IMAGES = 4;
export const MAX_HISTORY = 20;
export const MAX_BODY_BYTES = 12_000_000;

const symbolSchema = z
  .string()
  .trim()
  .regex(/^[A-Za-z]{4}(?:\.JK)?$/, "Simbol harus 4 huruf (opsional .JK).");

const imageSchema = z
  .string()
  .max(MAX_IMAGE_CHARS, "Gambar terlalu besar.")
  .refine(
    (value) => value.startsWith("data:image/") || value.length > 0,
    "Format gambar tidak valid."
  );

export const analyzeRequestSchema = z
  .object({
    prompt: z.string().max(4000, "Prompt maksimal 4000 karakter.").optional(),
    mode: z.enum(["quick", "full"]).optional(),
    confirmedSymbol: symbolSchema.optional(),
    images: z.array(imageSchema).max(MAX_IMAGES).optional(),
  })
  .superRefine((value, ctx) => {
    const hasPrompt = Boolean(value.prompt?.trim());
    const hasImages = Boolean(value.images?.length);
    if (!hasPrompt && !hasImages) {
      ctx.addIssue({
        code: "custom",
        path: ["prompt"],
        message: "Prompt atau gambar wajib diisi.",
      });
    }
  });

export const qaRequestSchema = z
  .object({
    question: z.string().max(4000, "Pertanyaan maksimal 4000 karakter.").optional(),
    reportId: z
      .string()
      .regex(/^rep_[A-Za-z0-9_-]{8,80}$/, "Laporan tidak valid atau sudah kedaluwarsa; muat ulang emiten."),
    history: z
      .array(
        z.object({
          role: z.enum(["user", "assistant"]),
          text: z.string().max(4000),
        })
      )
      .max(MAX_HISTORY)
      .optional(),
    images: z.array(imageSchema).max(MAX_IMAGES).optional(),
  })
  .superRefine((value, ctx) => {
    if (!value.question?.trim() && !value.images?.length) {
      ctx.addIssue({
        code: "custom",
        path: ["question"],
        message: "Pertanyaan atau gambar wajib diisi.",
      });
    }
  });

export const compareRequestSchema = z.object({
  symbolA: symbolSchema.optional(),
  symbolB: symbolSchema.optional(),
  prompt: z.string().max(4000).optional(),
});

export type AnalyzeRequest = z.infer<typeof analyzeRequestSchema>;
export type QaRequest = z.infer<typeof qaRequestSchema>;
export type CompareRequest = z.infer<typeof compareRequestSchema>;

export function bodyTooLarge(req: Request): boolean {
  const contentLength = Number(req.headers.get("content-length") ?? 0);
  return Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES;
}

export function validationMessage(error: z.ZodError): string {
  if (error.issues.some((issue) => issue.path.includes("reportId"))) {
    return "Laporan tidak valid atau sudah kedaluwarsa; muat ulang emiten.";
  }
  return error.issues.map((issue) => issue.message).slice(0, 3).join(" ");
}
