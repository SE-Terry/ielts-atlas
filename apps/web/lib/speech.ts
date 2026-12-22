"use client";
import { useCallback, useEffect, useRef, useState } from "react";

/**
 * The examiner's voice: the browser's own speech, and only voices installed on this device. Voices
 * that send the text to a company's servers are left out. The question is always on the screen, so a
 * browser without a usable voice loses nothing but the sound. No voice is recorded or imitated.
 */
type Voice = Pick<SpeechSynthesisVoice, "lang" | "localService" | "default" | "name">;
const ORDER = ["en-gb", "en-au", "en-nz", "en-ie", "en-us", "en-ca"];
export function pickVoice<V extends Voice>(voices: V[]): V | null {
  const rank = (v: V) => {
    const at = ORDER.indexOf(v.lang.toLowerCase().replace("_", "-"));
    // eSpeak is understandable but hard to listen to: the last choice.
    return (at < 0 ? ORDER.length : at) + (/espeak/i.test(v.name) ? 20 : 0);
  };
  return voices.filter((v) => v.localService && /^en\b/i.test(v.lang.replace("_", "-"))).sort((a, b) => rank(a) - rank(b))[0] ?? null;
}
/** Longest time a sentence may take before the page goes on without hearing "finished" (some browsers never say so). */
export const patience = (text: string) => 4_000 + text.length * 130;

const KEY = "atlas-examiner-voice";
export type VoiceState = "none" | "idle" | "speaking" | "paused";
export function useExaminerVoice() {
  const [voice, setVoice] = useState<SpeechSynthesisVoice | null>(null);
  const [on, setOn] = useState(true);
  const [state, setState] = useState<"idle" | "speaking" | "paused">("idle");
  const finish = useRef<(() => void) | null>(null);

  useEffect(() => {
    try {
      setOn(localStorage.getItem(KEY) !== "off");
    } catch {}
    const synth = window.speechSynthesis;
    if (!synth || typeof SpeechSynthesisUtterance === "undefined") return;
    const load = () => setVoice(pickVoice(synth.getVoices()));
    load();
    synth.addEventListener?.("voiceschanged", load);
    return () => {
      synth.removeEventListener?.("voiceschanged", load);
      synth.cancel();
      finish.current?.();
    };
  }, []);

  const stop = useCallback(() => {
    window.speechSynthesis?.cancel();
    finish.current?.();
  }, []);
  /** Resolves when the sentence has been spoken, was stopped, or cannot be spoken. */
  const say = useCallback(
    (text: string, force = false) =>
      new Promise<void>((resolve) => {
        const synth = window.speechSynthesis;
        finish.current?.();
        if (!voice || !synth || (!on && !force) || !text) return resolve();
        synth.cancel();
        const u = new SpeechSynthesisUtterance(text);
        u.voice = voice;
        u.lang = voice.lang;
        u.rate = 0.95;
        let waited = 0;
        // Counts only while speaking, so a paused question is not cut off.
        const watch = setInterval(() => {
          if (!synth.paused) waited += 500;
          if (waited > patience(text)) end();
        }, 500);
        const end = () => {
          if (finish.current !== end) return;
          finish.current = null;
          clearInterval(watch);
          setState("idle");
          resolve();
        };
        finish.current = end;
        u.onend = end;
        u.onerror = end;
        setState("speaking");
        synth.speak(u);
      }),
    [voice, on],
  );
  const pause = () => {
    window.speechSynthesis.pause();
    setState("paused");
  };
  const resume = () => {
    window.speechSynthesis.resume();
    setState("speaking");
  };
  const toggle = () => {
    if (on) stop();
    try {
      localStorage.setItem(KEY, on ? "off" : "on");
    } catch {}
    setOn(!on);
  };
  return { state: (voice ? state : "none") as VoiceState, on: on && Boolean(voice), available: Boolean(voice), say, stop, pause, resume, toggle };
}
export type ExaminerVoice = ReturnType<typeof useExaminerVoice>;
