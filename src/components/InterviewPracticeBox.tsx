"use client";

import { useState, useEffect, useRef } from "react";
import {
  Mic,
  MicOff,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Sparkles,
  RotateCcw,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import type { GuidanceLanguage } from "@/lib/language";
import type {
  InterviewPracticeAttempt,
  InterviewQuestion,
} from "@/types/career";

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: SpeechRecognitionResultEvent) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface SpeechRecognitionResultEvent {
  results: ArrayLike<ArrayLike<{ transcript: string }>>;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionInstance;

function getSpeechRecognitionConstructor(): SpeechRecognitionConstructor | null {
  if (typeof window === "undefined") return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

interface InterviewPracticeBoxProps {
  question: InterviewQuestion;
  language: GuidanceLanguage;
  onSaveAttempt: (attempt: InterviewPracticeAttempt) => void;
}

const MIN_ANSWER_LEN = 20;
const MAX_ANSWER_LEN = 2000;

function getScoreBadgeClass(score: number): string {
  if (score >= 8) {
    return "bg-emerald-600 text-white";
  }
  if (score >= 5) {
    return "bg-amber-500 text-white";
  }
  return "bg-red-600 text-white";
}

export function InterviewPracticeBox({
  question,
  language,
  onSaveAttempt,
}: InterviewPracticeBoxProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [answerText, setAnswerText] = useState("");
  const [isGrading, setIsGrading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [showStrongerAnswer, setShowStrongerAnswer] = useState(false);
  const [showEditor, setShowEditor] = useState(true);

  const [speechSupported, setSpeechSupported] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) {
        setSpeechSupported(Boolean(getSpeechRecognitionConstructor()));
      }
    });
    return () => {
      cancelled = true;
      recognitionRef.current?.stop();
    };
  }, []);

  const attempts = question.attempts ?? [];
  const latestAttempt =
    attempts.length > 0 ? attempts[attempts.length - 1] : null;
  const bestScore =
    attempts.length > 0 ? Math.max(...attempts.map((a) => a.score)) : null;

  function handleToggleMic() {
    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }

    const SpeechCtor = getSpeechRecognitionConstructor();
    if (!SpeechCtor) return;

    const recognition = new SpeechCtor();
    recognition.lang = "en-IN";
    recognition.interimResults = false;
    recognition.continuous = false;

    recognition.onresult = (event) => {
      const transcripts: string[] = [];
      for (let i = 0; i < event.results.length; i++) {
        const result = event.results[i];
        if (result[0]?.transcript) {
          transcripts.push(result[0].transcript.trim());
        }
      }
      const spoken = transcripts.join(" ").trim();
      if (spoken) {
        setAnswerText((prev) =>
          prev.trim() ? `${prev.trim()} ${spoken}` : spoken
        );
      }
    };

    recognition.onerror = () => {
      setIsListening(false);
    };

    recognition.onend = () => {
      setIsListening(false);
    };

    recognitionRef.current = recognition;
    setIsListening(true);
    recognition.start();
  }

  async function handleGetFeedback() {
    setErrorMessage(null);
    const trimmed = answerText.trim();

    if (trimmed.length < MIN_ANSWER_LEN) {
      setErrorMessage(
        `Please write at least ${MIN_ANSWER_LEN} characters (${trimmed.length}/${MIN_ANSWER_LEN}).`
      );
      return;
    }

    if (trimmed.length > MAX_ANSWER_LEN) {
      setErrorMessage(
        `Answer must be at most ${MAX_ANSWER_LEN} characters (${trimmed.length}/${MAX_ANSWER_LEN}).`
      );
      return;
    }

    setIsGrading(true);
    try {
      const res = await fetch("/api/grade-answer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: question.question,
          what_a_good_answer_covers: question.what_a_good_answer_covers,
          answer: trimmed,
          language,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to grade your answer.");
      }

      const attempt: InterviewPracticeAttempt = {
        answer: trimmed,
        score: data.score as number,
        covered: (data.covered || []) as string[],
        missing: (data.missing || []) as string[],
        feedback: data.feedback as string,
        better_answer: data.better_answer as string,
        createdAt: new Date().toISOString(),
      };

      onSaveAttempt(attempt);
      setShowEditor(false);
      setShowStrongerAnswer(false);
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : "Could not grade your answer. Please try again."
      );
    } finally {
      setIsGrading(false);
    }
  }

  function handleRetry() {
    setAnswerText("");
    setErrorMessage(null);
    setShowStrongerAnswer(false);
    setShowEditor(true);
  }

  const trimmedLen = answerText.trim().length;

  return (
    <div className="pt-1 space-y-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => {
            setIsOpen((prev) => !prev);
            if (!isOpen && latestAttempt) {
              setShowEditor(false);
            }
          }}
          className="h-7 text-xs border-indigo-200 text-indigo-700 hover:bg-indigo-50"
        >
          {isOpen ? "Close practice" : "Practice answer"}
        </Button>

        {bestScore !== null && (
          <Badge className={`${getScoreBadgeClass(bestScore)} text-xs`}>
            Best: {bestScore}/10
          </Badge>
        )}
      </div>

      {isOpen && (
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-3">
          {showEditor || !latestAttempt ? (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-700">
                  Your answer ({MIN_ANSWER_LEN}–{MAX_ANSWER_LEN} characters)
                </span>
                <span
                  className={`text-xs ${
                    trimmedLen > MAX_ANSWER_LEN
                      ? "text-red-600 font-medium"
                      : "text-slate-600"
                  }`}
                >
                  {trimmedLen} / {MAX_ANSWER_LEN}
                </span>
              </div>

              <Textarea
                rows={4}
                placeholder="Type your answer or use the microphone..."
                value={answerText}
                onChange={(e) => {
                  setAnswerText(e.target.value);
                  if (errorMessage) setErrorMessage(null);
                }}
              />

              {errorMessage && (
                <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-2.5 text-xs text-red-800">
                  <AlertCircle className="h-4 w-4 shrink-0 text-red-600 mt-0.5" />
                  <span>{errorMessage}</span>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  {speechSupported && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={isGrading}
                      onClick={handleToggleMic}
                      className={
                        isListening
                          ? "border-red-300 bg-red-50 text-red-700"
                          : "bg-white"
                      }
                    >
                      {isListening ? (
                        <>
                          <MicOff className="mr-1.5 h-3.5 w-3.5" />
                          Stop listening
                        </>
                      ) : (
                        <>
                          <Mic className="mr-1.5 h-3.5 w-3.5 text-indigo-600" />
                          Speak answer
                        </>
                      )}
                    </Button>
                  )}
                </div>

                <Button
                  type="button"
                  size="sm"
                  disabled={
                    isGrading ||
                    trimmedLen < MIN_ANSWER_LEN ||
                    trimmedLen > MAX_ANSWER_LEN
                  }
                  onClick={handleGetFeedback}
                  className="bg-brand-gradient text-white border-0 shadow-sm"
                >
                  {isGrading ? (
                    <>
                      <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                      Grading...
                    </>
                  ) : (
                    <>
                      <Sparkles className="mr-1.5 h-3.5 w-3.5" />
                      Get feedback
                    </>
                  )}
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Badge className={getScoreBadgeClass(latestAttempt.score)}>
                    Score: {latestAttempt.score}/10
                  </Badge>
                  <span className="text-xs text-slate-600">
                    Attempt {attempts.length}
                  </span>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={handleRetry}
                  className="h-7 text-xs bg-white"
                >
                  <RotateCcw className="mr-1.5 h-3 w-3" />
                  Retry
                </Button>
              </div>

              <p className="text-xs text-slate-700 leading-relaxed">
                {latestAttempt.feedback}
              </p>

              {latestAttempt.covered.length > 0 && (
                <div className="space-y-1">
                  <p className="text-xs font-semibold text-emerald-800">
                    Covered
                  </p>
                  <ul className="space-y-1">
                    {latestAttempt.covered.map((item, idx) => (
                      <li
                        key={idx}
                        className="flex items-start gap-1.5 text-xs text-emerald-800"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600 mt-0.5" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {latestAttempt.missing.length > 0 && (
                <div className="space-y-1">
                  <p className="text-xs font-semibold text-amber-800">
                    Missing
                  </p>
                  <ul className="space-y-1">
                    {latestAttempt.missing.map((item, idx) => (
                      <li
                        key={idx}
                        className="flex items-start gap-1.5 text-xs text-amber-800"
                      >
                        <AlertCircle className="h-3.5 w-3.5 shrink-0 text-amber-600 mt-0.5" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div>
                <button
                  type="button"
                  onClick={() => setShowStrongerAnswer((prev) => !prev)}
                  className="text-xs font-medium text-indigo-600 hover:text-indigo-800 cursor-pointer"
                >
                  {showStrongerAnswer
                    ? "Hide stronger answer"
                    : "Show a stronger answer"}
                </button>
                {showStrongerAnswer && (
                  <p className="mt-1.5 text-xs text-slate-700 rounded-lg border border-indigo-100 bg-indigo-50/50 p-2.5 leading-relaxed">
                    {latestAttempt.better_answer}
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
