import { GoogleGenAI, type Schema } from "@google/genai";
import type { ZodType } from "zod";

interface GenerateStructuredOptions<T> {
  systemInstruction?: string;
  prompt: string;
  responseSchema: Schema;
  zodSchema: ZodType<T>;
}

function getGeminiClient(): { ai: GoogleGenAI; model: string } {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      "GEMINI_API_KEY is not configured. Please add it to .env.local."
    );
  }

  const model = process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash";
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
}: GenerateStructuredOptions<T>): Promise<T> {
  const { ai, model } = getGeminiClient();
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
        throw new Error("Gemini returned an empty response.");
      }

      const parsed = JSON.parse(extractJsonText(text));
      const validated = zodSchema.parse(parsed);
      return validated;
    } catch (error) {
      lastError = error;
    }
  }

  const message =
    lastError instanceof Error ? lastError.message : "Unknown AI error";
  throw new Error(`AI request failed after 2 attempts: ${message}`);
}
