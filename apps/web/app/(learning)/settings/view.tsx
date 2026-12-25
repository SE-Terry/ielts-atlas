"use client";
import type { Preferences } from "@atlas/contracts";
import { useEffect, useId, useState } from "react";
import { messageOf } from "@/lib/api";
import { geminiBack } from "@/lib/gemini";
import { GOOGLE_NOTICE } from "@/lib/google-notice";
import { useAIPreferences, useMe, useSaveAIPreferences, useSaveAudioConsent, useSavePreferences, useSaveWordSettings, useWordSettings } from "@/lib/queries";
import { AudioDisclosure, CloudDisclosure, TutorDisclosure } from "@/components/ai/request";
import { Button, Failure, Input, Label, LinkButton, Notice, PageHeader, SectionTitle, Segmented, Select, Skeleton, cx } from "@/components/ui";

const skillList = ["writing", "speaking", "reading", "listening"] as const;
const sizes = [
  ["1rem", "Small"],
  ["1.0625rem", "Default"],
  ["1.1875rem", "Large"],
  ["1.3125rem", "Extra large"],
] as const;

export function Settings() {
  const me = useMe();
  return (
    <>
      <PageHeader title="Settings" lede="Your study preferences are saved to your account. Display settings apply to this device." actions={<LinkButton href="/learning/settings">Plan settings</LinkButton>} />
      <div className="grid grid-cols-1 max-w-5xl gap-12 lg:grid-cols-2">
        {me.isPending ? <Skeleton className="h-[38rem] sm:h-[27.25rem]" /> : me.error ? <Failure message={messageOf(me.error)} retry={() => me.refetch()} /> : <StudyForm initial={me.data.preferences} name={me.data.name} email={me.data.email} />}
        <Display />
      </div>
      <WordSettings />
      <AISettings />
    </>
  );
}

function StudyForm({ initial, name, email }: { initial: Preferences; name: string; email: string }) {
  const id = useId();
  const save = useSavePreferences();
  const [p, setP] = useState<Preferences>(initial);
  const [saved, setSaved] = useState(false);
  const dirty = JSON.stringify(p) !== JSON.stringify(initial);
  const patch = (x: Partial<Preferences>) => {
    setSaved(false);
    setP((prev) => {
      const next = { ...prev, ...x };
      for (const k of Object.keys(next) as (keyof Preferences)[]) if (next[k] === undefined || next[k] === "") delete next[k];
      return next;
    });
  };
  return (
    <form
      aria-labelledby="study" data-tour="set-study"
      onSubmit={(e) => {
        e.preventDefault();
        // The server replaces the whole preferences object, so send all of it.
        save.mutate(
          { ...p, timezone: p.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone },
          {
            // Adopt what the server stored (it includes the timezone added here), so the form is clean.
            onSuccess: (stored) => {
              setP(stored);
              setSaved(true);
            },
          },
        );
      }}
      className="space-y-5"
    >
      <SectionTitle id="study">Study plan</SectionTitle>
      <p className="text-sm text-ink-muted">
        Signed in as <strong className="text-ink">{name}</strong> ({email}).
      </p>
      <div>
        <Label htmlFor={`${id}-m`}>Exam module</Label>
        <Select id={`${id}-m`} value={p.module ?? ""} onChange={(e) => patch({ module: (e.target.value || undefined) as Preferences["module"] })}>
          <option value="">Not set</option>
          <option value="Academic">Academic</option>
          <option value="General Training">General Training</option>
        </Select>
      </div>
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
        <div>
          <Label htmlFor={`${id}-e`}>Exam date</Label>
          <Input id={`${id}-e`} type="date" value={p.exam ?? ""} onChange={(e) => patch({ exam: e.target.value || undefined })} />
        </div>
        <div>
          <Label htmlFor={`${id}-t`} hint="(your goal)">
            Target band
          </Label>
          <Select id={`${id}-t`} value={p.target?.toString() ?? ""} onChange={(e) => patch({ target: e.target.value ? Number(e.target.value) : undefined })}>
            <option value="">Not set</option>
            {Array.from({ length: 11 }, (_, i) => 4 + i * 0.5).map((b) => (
              <option key={b} value={b}>
                {b.toFixed(1)}
              </option>
            ))}
          </Select>
        </div>
      </div>
      <fieldset>
        <legend className="mb-1 text-sm font-bold">Skills to focus on</legend>
        <p className="mb-2 text-xs text-ink-muted">The Overview suggests these first when nothing else is waiting.</p>
        <div className="flex flex-wrap gap-x-5">
          {skillList.map((s) => (
            <label key={s} className="inline-flex min-h-10 cursor-pointer items-center gap-2 text-sm capitalize">
              <input
                type="checkbox"
                className="size-4 accent-[var(--primary)]"
                checked={p.skills?.includes(s) ?? false}
                onChange={(e) => {
                  const next = e.target.checked ? [...(p.skills ?? []), s] : (p.skills ?? []).filter((x) => x !== s);
                  patch({ skills: next.length ? next : undefined });
                }}
              />
              {s}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant="primary" busy={save.isPending} disabled={!dirty || save.isPending}>
          Save study plan
        </Button>
        <span aria-live="polite" className="text-sm">
          {save.error ? <span className="text-wrong">{messageOf(save.error)}</span> : saved && !dirty ? <span className="text-correct">Saved</span> : null}
        </span>
      </div>
    </form>
  );
}

function Display() {
  const [theme, setTheme] = useState("system");
  const [size, setSize] = useState("1.0625rem");
  useEffect(() => {
    setTheme(localStorage.getItem("atlas-theme") ?? "system");
    setSize(localStorage.getItem("atlas-reading-size") ?? "1.0625rem");
  }, []);
  useEffect(() => {
    const media = matchMedia("(prefers-color-scheme: dark)");
    const apply = () => document.documentElement.classList.toggle("dark", theme === "dark" || (theme === "system" && media.matches));
    apply();
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, [theme]);
  return (
    <section aria-labelledby="display" data-tour="set-display" className="space-y-6">
      <SectionTitle id="display">Display on this device</SectionTitle>
      <Segmented
        name="theme"
        legend="Theme"
        value={theme}
        options={[["system", "Match device"], ["light", "Light"], ["dark", "Dark"]]}
        onChange={(v) => {
          setTheme(v);
          localStorage.setItem("atlas-theme", v);
        }}
      />
      <div>
        <Segmented
          name="size"
          legend="Reading text size"
          value={size}
          options={sizes}
          onChange={(v) => {
            setSize(v);
            localStorage.setItem("atlas-reading-size", v);
            document.documentElement.style.setProperty("--reading-size", v);
          }}
        />
        <p className="mt-2 text-xs text-ink-muted">Used for passages, prompts and answers.</p>
        <p className="prose-reading mt-4 rounded-md border border-rule bg-surface px-4 py-3">
          Some people believe that unpaid community service should be a compulsory part of high school programmes.
        </p>
      </div>
    </section>
  );
}

/** Word look-up: what goes to Google, a switch for it, and the credits its sources ask for. */
function WordSettings() {
  const settings = useWordSettings();
  const save = useSaveWordSettings();
  // The box follows the learner at once and goes back if it could not be saved.
  const [wanted, setWanted] = useState<boolean | null>(null);
  const link = "underline underline-offset-2";
  return (
    <section id="look-up" aria-labelledby="look-up-title" data-tour="set-words" className="mt-12 max-w-3xl space-y-4">
      <SectionTitle id="look-up-title">Word look-up</SectionTitle>
      <p className="text-sm">
        Select a word on a page to see its Vietnamese, a simple meaning and a link to Cambridge. It is off in mock exams, diagnostic tests and practice under test conditions.
      </p>
      {settings.data ? (
        <label className="flex min-h-11 w-fit cursor-pointer items-center gap-3 text-sm font-bold">
          <input
            type="checkbox"
            checked={wanted ?? settings.data.vietnamese}
            onChange={(e) => {
              setWanted(e.target.checked);
              save.mutate({ vietnamese: e.target.checked }, { onError: () => setWanted(null) });
            }}
            className="size-4 accent-[var(--primary)]"
          />
          Show Vietnamese
        </label>
      ) : null}
      <span className="block text-sm" role="status">
        {save.isSuccess ? <span className="text-correct">Saved</span> : null}
      </span>
      {save.error ? (
        <p role="alert" className="text-sm text-wrong">
          {messageOf(save.error)}
        </p>
      ) : null}
      <p className="text-sm">
        For the Vietnamese, this server sends the word alone to Google: never the sentence, the page or who asked. A selection that no dictionary knows is never sent. Each answer is kept and used
        for everybody. Where Google was wrong, Atlas may show a text of its own, marked “Corrected by Atlas”. This is separate from your choices about AI feedback.
      </p>
      <p className="text-sm text-ink-muted">
        Simple meanings come from{" "}
        <a href="https://simple.wiktionary.org/" target="_blank" rel="noreferrer noopener" className={link}>
          Simple English Wiktionary
        </a>{" "}
        (
        <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noreferrer noopener" className={link}>
          CC BY-SA 4.0
        </a>
        ), as extracted by{" "}
        <a href="https://kaikki.org/" target="_blank" rel="noreferrer noopener" className={link}>
          kaikki.org
        </a>{" "}
        and shortened here. Cambridge opens on its own site; Atlas shows none of its text.
      </p>
      <details className="text-xs text-ink-muted">
        <summary className="tap cursor-pointer font-bold">Google Translate notice</summary>
        <p className="mt-2">{GOOGLE_NOTICE}</p>
      </details>
    </section>
  );
}

function AISettings() {
  const prefs = useAIPreferences();
  const save = useSaveAIPreferences();
  const [agree, setAgree] = useState(false);
  const [agreeTutor, setAgreeTutor] = useState(false);
  if (!prefs.data || !(prefs.data.enabled || prefs.data.speakingAudio || prefs.data.tutor)) return null;
  const p = prefs.data;
  const both = p.providers.gemini && p.providers.local;
  return (
    <section id="ai" aria-labelledby="ai-title" data-tour="set-ai" className="mt-12 max-w-3xl space-y-4">
      <SectionTitle id="ai-title">AI feedback</SectionTitle>
      <p className="text-sm">
        Current setting:{" "}
        <strong>{p.cloudConsent && p.mode === "dual" ? "two reviewers (local AI and Google Gemini)" : "local AI reviewer only"}</strong>
        {p.consentAt ? <span className="text-ink-muted"> · agreed {new Date(p.consentAt).toLocaleDateString()}</span> : null}
      </p>
      {p.geminiPause && (p.cloudConsent || p.audioConsent) ? <Notice>{geminiBack(p.geminiPause)} Until then, Qwen, the AI on this server, does the work. Your choices below stay as they are.</Notice> : null}
      {both ? <CloudDisclosure /> : null}
      {both && !p.cloudConsent ? <TutorDisclosure /> : null}
      {p.cloudConsent ? (
        <Button busy={save.isPending} onClick={() => save.mutate({ mode: "local", cloudConsent: false })}>
          Stop sending work to Google
        </Button>
      ) : both ? (
        <div className="space-y-3">
          <label className="flex cursor-pointer items-start gap-3 text-sm">
            <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-1 size-4 accent-[var(--primary)]" />
            I agree to send my Writing answers and my tutor questions to Google Gemini.
          </label>
          <Button variant="primary" disabled={!agree} busy={save.isPending} onClick={() => save.mutate({ mode: "dual", cloudConsent: true })}>
            Use two reviewers
          </Button>
        </div>
      ) : null}
      {p.cloudConsent && p.providers.gemini && p.tutor ? (
        p.tutorConsent ? (
          <p className="text-sm">
            Tutor: <strong>Google Gemini answers ordinary questions</strong>, this server answers questions about private material.
          </p>
        ) : (
          <div className="space-y-3 border-t border-rule pt-4">
            <p className="text-sm">
              Tutor: <strong>all questions are answered on this server</strong>. You agreed to send Writing answers, before there was a notice about tutor questions.
            </p>
            <TutorDisclosure />
            <label className="flex cursor-pointer items-start gap-3 text-sm">
              <input type="checkbox" checked={agreeTutor} onChange={(e) => setAgreeTutor(e.target.checked)} className="mt-1 size-4 accent-[var(--primary)]" />
              I also agree to send my tutor questions to Google Gemini.
            </label>
            <Button variant="primary" disabled={!agreeTutor} busy={save.isPending} onClick={() => save.mutate({ mode: p.mode, cloudConsent: true })}>
              Allow Gemini for the tutor
            </Button>
          </div>
        )
      ) : null}
      {save.error ? (
        <p role="alert" className="text-sm text-wrong">
          {messageOf(save.error)}
        </p>
      ) : null}
      {p.speakingAudio ? <AudioSettings /> : null}
    </section>
  );
}

/** Speaking recordings: a separate, recording-specific consent (never implied by the Writing consent above). */
function AudioSettings() {
  const prefs = useAIPreferences();
  const save = useSaveAudioConsent();
  const [agree, setAgree] = useState(false);
  if (!prefs.data) return null;
  const p = prefs.data;
  return (
    <div className="space-y-4 border-t border-rule pt-6">
      <h3 className="font-bold text-ink">Speaking recordings</h3>
      {!p.speaking.cloudAudio ? (
        <p className="text-sm">Speaking feedback is local only on this server right now: recordings are never sent to Google.</p>
      ) : (
        <>
          <p className="text-sm">
            Current setting:{" "}
            <strong>{p.audioConsent ? "two reviewers (Google Gemini listens to recordings)" : "recordings stay on this server (local reviewer only)"}</strong>
            {p.audioConsentAt ? <span className="text-ink-muted"> · agreed {new Date(p.audioConsentAt).toLocaleDateString()}</span> : null}
          </p>
          <AudioDisclosure />
          {p.audioConsent ? (
            <Button busy={save.isPending} onClick={() => save.mutate(false)}>
              Stop sending recordings to Google
            </Button>
          ) : (
            <div className="space-y-3">
              <label className="flex cursor-pointer items-start gap-3 text-sm">
                <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-1 size-4 accent-[var(--primary)]" />
                I agree to send my Speaking recordings to Google Gemini for review.
              </label>
              <Button variant="primary" disabled={!agree} busy={save.isPending} onClick={() => save.mutate(true)}>
                Allow for Speaking recordings
              </Button>
            </div>
          )}
        </>
      )}
      {save.error ? (
        <p role="alert" className="text-sm text-wrong">
          {messageOf(save.error)}
        </p>
      ) : null}
    </div>
  );
}
