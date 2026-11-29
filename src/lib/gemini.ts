import { GoogleGenAI, type Schema } from "@google/genai";
import type { ZodType } from "zod";

interface GenerateStructuredOptions<T> {
  systemInstruction?: string;
  prompt: string;
  responseSchema: Schema;
  zodSchema: ZodType<T>;
  useFallbackModel?: boolean;
}

export class GeminiRateLimitError extends Error {
  constructor() {
    super("The AI is busy right now. Please try again in a minute.");
    this.name = "GeminiRateLimitError";
  }
}

function isRateLimitError(error: unknown): boolean {
  if (!error) return false;
  if (
    typeof error === "object" &&
    "status" in error &&
    (error as { status?: number }).status === 429
  ) {
    return true;
  }
  const msg =
    error instanceof Error
      ? error.message.toLowerCase()
      : String(error).toLowerCase();
  return (
    msg.includes("429") ||
    msg.includes("resource_exhausted") ||
    msg.includes("rate limit") ||
    msg.includes("quota")
  );
}

function getGeminiClient(useFallbackModel = false): {
  ai: GoogleGenAI;
  model: string;
} {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      "GEMINI_API_KEY is not configured. Please add it to .env.local."
    );
  }

  const primaryModel = process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash";
  const fallbackModel =
    process.env.GEMINI_FALLBACK_MODEL?.trim() || primaryModel;
  const model = useFallbackModel ? fallbackModel : primaryModel;
  return {
    ai: new GoogleGenAI({ apiKey }),
    model,
  };
}

function extractJsonText(raw: string): string {
  const trimmed = raw.trim();
  const fencedMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fencedMatch ? fencedMatch[1].trim() : trimmed;
}

/**
 * Calls Gemini with a JSON response schema, validates with Zod,
 * and retries once if the response is invalid JSON or fails validation.
 */
export async function generateStructuredJson<T>({
  systemInstruction,
  prompt,
  responseSchema,
  zodSchema,
  useFallbackModel = false,
}: GenerateStructuredOptions<T>): Promise<T> {
  const { ai, model } = getGeminiClient(useFallbackModel);
  let lastError: unknown;

  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const response = await ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          systemInstruction,
          responseMimeType: "application/json",
          responseSchema,
        },
      });

      const text = response.text;
      if (!text) {
        throw new Error("The AI returned an empty response.");
      }

      const parsed = JSON.parse(extractJsonText(text));
      const validated = zodSchema.parse(parsed);
      return validated;
    } catch (error) {
      lastError = error;
      console.error(
        `[Gemini] Model "${model}" attempt ${attempt} failed:`,
        error instanceof Error ? error.message : error
      );
      if (isRateLimitError(error)) {
        throw new GeminiRateLimitError();
      }
    }
  }

  if (isRateLimitError(lastError)) {
    throw new GeminiRateLimitError();
  }

  if (
    lastError instanceof Error &&
    lastError.message.includes("GEMINI_API_KEY")
  ) {
    throw lastError;
  }

  throw new Error(
    "We couldn't get a valid response from the AI right now. Please try again."
  );
}

export function getAiErrorDetails(error: unknown): {
  status: number;
  message: string;
} {
  if (error instanceof GeminiRateLimitError || isRateLimitError(error)) {
    return {
      status: 429,
      message: "The AI is busy right now. Please try again in a minute.",
    };
  }
  const message =
    error instanceof Error
      ? error.message
      : "We couldn't complete the AI request. Please try again.";
  return { status: 500, message };
}
