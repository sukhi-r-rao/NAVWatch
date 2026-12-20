"use client";

import { useEffect, useRef, useState } from "react";

/* The browser's speech recognition (Chrome, Edge, Safari). TypeScript has no types for it yet. */
type Recognition = {
  lang: string;
  interimResults: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  abort: () => void;
  stop: () => void;
};
type RecognitionClass = new () => Recognition;

const recognitionClass = () => {
  const w = window as unknown as { SpeechRecognition?: RecognitionClass; webkitSpeechRecognition?: RecognitionClass };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
};

const MESSAGES: Record<string, string> = {
  "not-allowed": "Microphone access is blocked.",
  "service-not-allowed": "Voice input is not allowed in this browser.",
  "no-speech": "Didn't hear anything. Try again.",
  "audio-capture": "No microphone found.",
  network: "Voice input needs an internet connection.",
};

/** Speak a question: `onText` receives the words heard so far. */
export function useVoiceInput(onText: (text: string) => void) {
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const current = useRef<Recognition | null>(null);

  useEffect(() => {
    setSupported(!!recognitionClass());
    return () => current.current?.abort();
  }, []);

  const start = () => {
    const Class = recognitionClass();
    if (!Class) return;
    current.current?.abort();
    const r = new Class();
    r.lang = "en-IN";
    r.interimResults = true;
    r.onresult = (e) => onText(Array.from(e.results, (x) => x[0].transcript).join(""));
    r.onerror = (e) => {
      if (e.error !== "aborted") setError(MESSAGES[e.error] ?? "Voice input didn't work. Please type instead.");
    };
    r.onend = () => {
      if (current.current === r) setListening(false);
    };
    current.current = r;
    setError(null);
    setListening(true);
    r.start();
  };

  /** Stop and drop anything still being recognised, so it can't refill the box after sending. */
  const stop = () => {
    current.current?.abort();
    setListening(false);
  };

  return { supported, listening, error, start, stop };
}
