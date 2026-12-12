"use client";

import { useEffect, useState } from "react";
import type { LinkedInLesson } from "@/lib/database.types";
import { nextLessonNumber } from "@/lib/social/linkedinLessons";

// "AI in Practice" — a numbered series of practical-AI lessons for the owner's
// PERSONAL LinkedIn profile. Generate → edit → Copy → paste yourself. Fully
// separate from the company-page posts above: no scheduling, no feed, no link.

export default function LinkedInLessonsPanel() {
  const [lessons, setLessons] = useState<LinkedInLesson[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [topic, setTopic] = useState("");
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    fetch("/api/social/linkedin/lessons")
      .then((res) => res.json().then((body) => ({ ok: res.ok, body })))
      .then(({ ok, body }) => {
        if (cancelled) return;
        if (ok) setLessons(body.lessons ?? []);
        else setError(body.error ?? "Couldn't load lessons");
        setLoaded(true);
      })
      .catch((e) => {
        if (cancelled) return;
        setError((e as Error).message);
        setLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const nextNumber = nextLessonNumber(lessons);

  async function generate() {
    setGenerating(true);
    setError("");
    try {
      const res = await fetch("/api/social/linkedin/lessons", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ topic: topic.trim() || undefined }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      setLessons((prev) => [body.lesson, ...prev]);
      setTopic("");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setGenerating(false);
    }
  }

  return (
    <div className="bg-white border-2 border-[#B8860B] rounded-xl p-5 mt-8">
      <h2 className="text-lg font-semibold text-[#1A3A5C] mb-1">AI in Practice — your personal profile</h2>
      <p className="text-sm text-slate-500 mb-4">
        A numbered series of practical-AI lessons you post to your <strong>personal</strong> profile yourself. These never
        go through Zapier or the company page: generate one, edit it, click <strong>Copy</strong>, and paste it into
        LinkedIn.
      </p>

      {error && <div className="mb-3 p-2 rounded-lg bg-red-100 border border-red-300 text-red-700 text-sm">{error}</div>}

      <div className="flex gap-3 items-center">
        <input
          value={topic}
          onChange={(e) => setTopic(e.target.value)}
          placeholder="Optional: a technique to teach (leave blank to let Claude pick a new one)"
          className="flex-1 border border-slate-300 rounded-lg px-3 py-2 text-sm"
        />
        <button
          onClick={generate}
          disabled={generating}
          className="px-4 py-2 rounded-lg bg-[#1A3A5C] text-white text-sm font-medium hover:bg-[#15304a] transition-colors disabled:opacity-50 whitespace-nowrap"
        >
          {generating ? "Generating…" : `Generate Lesson ${nextNumber}`}
        </button>
      </div>

      <div className="mt-4 space-y-3">
        {loaded && lessons.length === 0 ? (
          <div className="border border-dashed border-[#B8860B] rounded-xl p-8 text-center text-slate-400 text-sm">
            No lessons yet — generate Lesson 1 to start the series.
          </div>
        ) : (
          lessons.map((l) => <LessonCard key={l.id} lesson={l} setLessons={setLessons} />)
        )}
      </div>
    </div>
  );
}

function LessonCard({
  lesson,
  setLessons,
}: {
  lesson: LinkedInLesson;
  setLessons: React.Dispatch<React.SetStateAction<LinkedInLesson[]>>;
}) {
  const [hook, setHook] = useState(lesson.hook ?? "");
  const [caption, setCaption] = useState(lesson.caption);
  const [hashtags, setHashtags] = useState(lesson.hashtags.join(", "));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  const dirty = hook !== (lesson.hook ?? "") || caption !== lesson.caption || hashtags !== lesson.hashtags.join(", ");

  async function save(patch: Partial<{ hook: string; caption: string; hashtags: string[]; status: "draft" | "posted" }>) {
    setSaving(true);
    setError("");
    try {
      const res = await fetch(`/api/social/linkedin/lessons/${lesson.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      setLessons((prev) => prev.map((l) => (l.id === lesson.id ? body.lesson : l)));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function copy() {
    const full = hashtags.trim()
      ? `${caption}\n\n${hashtags.split(",").map((h) => `#${h.trim()}`).filter((h) => h !== "#").join(" ")}`
      : caption;
    await navigator.clipboard.writeText(full);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  async function remove() {
    setError("");
    try {
      const res = await fetch(`/api/social/linkedin/lessons/${lesson.id}`, { method: "DELETE" });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error ?? `HTTP ${res.status}`);
      }
      setLessons((prev) => prev.filter((l) => l.id !== lesson.id));
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <div className="border border-slate-200 rounded-xl p-4">
      <div className="flex justify-between items-start mb-2">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-[10px] font-semibold uppercase tracking-wide px-2 py-0.5 rounded-full bg-[#B8860B]/15 text-[#8a6508]">
            Lesson {lesson.lesson_number}
          </span>
          <span
            className={`text-[10px] font-semibold uppercase tracking-wide px-2 py-0.5 rounded-full ${
              lesson.status === "posted" ? "bg-green-100 text-green-700" : "bg-slate-100 text-slate-600"
            }`}
          >
            {lesson.status}
          </span>
          {lesson.topic && <span className="text-xs text-slate-500">{lesson.topic}</span>}
        </div>
        <button onClick={remove} className="text-xs text-red-600 hover:underline">
          Delete
        </button>
      </div>

      <label className="block text-xs font-medium text-slate-500 mb-1">Hook (first line, shown before &quot;see more&quot;)</label>
      <input value={hook} onChange={(e) => setHook(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm mb-3 font-medium" />

      <label className="block text-xs font-medium text-slate-500 mb-1">Lesson</label>
      <textarea value={caption} onChange={(e) => setCaption(e.target.value)} rows={10} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm mb-3 whitespace-pre-wrap" />

      <label className="block text-xs font-medium text-slate-500 mb-1">Hashtags (comma-separated)</label>
      <input value={hashtags} onChange={(e) => setHashtags(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm mb-3" />

      {error && <p className="text-xs text-red-600 mb-2">{error}</p>}

      <div className="flex items-center gap-3 flex-wrap">
        {dirty && (
          <button
            onClick={() => save({ hook, caption, hashtags: hashtags.split(",").map((h) => h.trim()).filter(Boolean) })}
            disabled={saving}
            className="text-xs font-medium text-sky-700 hover:underline disabled:opacity-50"
          >
            {saving ? "Saving…" : "Save edits"}
          </button>
        )}
        <button onClick={copy} className="text-xs font-medium text-purple-600 hover:underline">
          {copied ? "Copied!" : "Copy caption + hashtags"}
        </button>
        {lesson.status === "draft" ? (
          <button onClick={() => save({ status: "posted" })} disabled={saving} className="text-xs font-medium text-green-700 hover:underline disabled:opacity-50">
            Mark as posted
          </button>
        ) : (
          <button onClick={() => save({ status: "draft" })} disabled={saving} className="text-xs font-medium text-slate-500 hover:underline disabled:opacity-50">
            Mark as not posted
          </button>
        )}
      </div>
    </div>
  );
}
