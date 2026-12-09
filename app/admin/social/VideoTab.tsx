"use client";

import { useMemo, useRef, useState } from "react";
import { createBrowserClient } from "@/lib/supabase-browser";
import type { SocialBrand, SocialVideoAsset, SocialVideoStatus } from "@/lib/database.types";
import HelpButton, { HelpStep, HelpNote } from "./HelpButton";

const STATUS_LABEL: Record<SocialVideoStatus, string> = {
  raw: "Raw",
  in_editing: "In Editing",
  ready: "Ready",
  posted: "Posted",
  generating: "Generating…",
  failed: "Failed",
};

const STATUS_STYLE: Record<SocialVideoStatus, string> = {
  raw: "bg-slate-100 text-slate-600",
  in_editing: "bg-amber-100 text-amber-700",
  ready: "bg-green-100 text-green-700",
  posted: "bg-sky-100 text-sky-700",
  generating: "bg-purple-100 text-purple-700",
  failed: "bg-red-100 text-red-700",
};

// generating/failed are set only by the background AI video-generation
// job (app/api/social/content/[id]/generate-video), never manually.
const MANUAL_STATUSES: SocialVideoStatus[] = ["raw", "in_editing", "ready", "posted"];

export default function VideoTab({
  brands,
  videoAssets,
  setVideoAssets,
}: {
  brands: SocialBrand[];
  videoAssets: SocialVideoAsset[];
  setVideoAssets: React.Dispatch<React.SetStateAction<SocialVideoAsset[]>>;
}) {
  const supabase = useMemo(() => createBrowserClient(), []);
  const [brandId, setBrandId] = useState(brands[0]?.id ?? "");
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const finalFileInputRef = useRef<Record<string, HTMLInputElement | null>>({});
  const [previewUrls, setPreviewUrls] = useState<Record<string, string>>({});
  const [previewLoading, setPreviewLoading] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState<Record<string, string>>({});
  const [deleting, setDeleting] = useState<string | null>(null);

  async function togglePreview(asset: SocialVideoAsset, which: "raw" | "final") {
    const key = `${asset.id}:${which}`;
    if (previewUrls[key]) {
      setPreviewUrls((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
      return;
    }
    setPreviewLoading(key);
    setPreviewError((prev) => ({ ...prev, [key]: "" }));
    try {
      const res = await fetch(`/api/social/video-assets/${asset.id}/preview-url?which=${which}`);
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      setPreviewUrls((prev) => ({ ...prev, [key]: body.url }));
    } catch (err) {
      setPreviewError((prev) => ({ ...prev, [key]: (err as Error).message }));
    } finally {
      setPreviewLoading(null);
    }
  }

  async function handleRawUpload(file: File) {
    if (!brandId) return;
    setUploading(true);
    setError("");
    try {
      const res = await fetch("/api/social/video-assets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ brandId, filename: file.name }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);

      const { error: uploadError } = await supabase.storage
        .from("social-video-assets")
        .uploadToSignedUrl(body.path, body.uploadToken, file);
      if (uploadError) throw new Error(uploadError.message);

      setVideoAssets((prev) => [body.asset, ...prev]);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  async function handleFinalUpload(asset: SocialVideoAsset, file: File) {
    setError("");
    try {
      const res = await fetch(`/api/social/video-assets/${asset.id}/final-upload-url`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ filename: file.name }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);

      const { error: uploadError } = await supabase.storage
        .from("social-video-assets")
        .uploadToSignedUrl(body.path, body.uploadToken, file);
      if (uploadError) throw new Error(uploadError.message);

      await updateAsset(asset.id, { status: "ready", finalPath: body.path });
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function updateAsset(id: string, patch: { status?: SocialVideoStatus; notes?: string; finalPath?: string; approved?: boolean }) {
    const res = await fetch(`/api/social/video-assets/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      setError(body.error ?? `HTTP ${res.status}`);
      return;
    }
    setVideoAssets((prev) => {
      const target = prev.find((v) => v.id === id);
      const clears = patch.approved === false || (!!patch.status && patch.status !== "ready" && patch.status !== "posted");
      return prev.map((v) => {
        // The other part of a 2-part series follows the approval, as the server does.
        const sibling = !!target?.series_id && v.series_id === target.series_id;
        if (v.id !== id && !(sibling && (patch.approved !== undefined || clears))) return v;
        const next = v.id === id ? { ...v, ...(patch.status ? { status: patch.status } : {}), ...(patch.finalPath ? { final_path: patch.finalPath } : {}) } : { ...v };
        if (patch.approved === true) next.approved_at = new Date().toISOString();
        else if (clears) next.approved_at = null;
        return next;
      });
    });
  }

  async function deleteAsset(id: string) {
    if (!window.confirm("Delete this video permanently? It will be unlinked from any posts and removed from storage. Posts already published stay live on their platform.")) return;
    setDeleting(id);
    setError("");
    try {
      const res = await fetch(`/api/social/video-assets/${id}`, { method: "DELETE" });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      setVideoAssets((prev) => prev.filter((v) => v.id !== id));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setDeleting(null);
    }
  }

  function brandName(id: string) {
    return brands.find((b) => b.id === id)?.name ?? "—";
  }

  return (
    <div>
      <div className="bg-white border-2 border-[#B8860B] rounded-xl p-5 mb-6">
        <div className="flex items-center gap-2 mb-3">
          <h2 className="text-lg font-semibold text-[#1A3A5C]">Upload raw footage</h2>
          <HelpButton title="How to use Video">
            <HelpNote>
              This is the manual editing pipeline for footage a human still needs to cut. If you already have a
              finished, ready-to-post video, use Media Studio&apos;s <strong>Import</strong> section instead — it
              brands it automatically and skips these steps.
            </HelpNote>
            <HelpStep n={1}>
              Pick a brand, then choose a raw video file (mp4/mov) to upload. It lands here with status{" "}
              <strong className="text-[#1A3A5C]">Raw</strong>.
            </HelpStep>
            <HelpStep n={2}>
              Click <strong className="text-[#1A3A5C]">Preview raw</strong> anytime to watch what was uploaded.
            </HelpStep>
            <HelpStep n={3}>
              Once the footage has been edited (by you or an editor), use{" "}
              <strong className="text-[#1A3A5C]">Upload finished edit</strong> to upload the final file — this
              automatically marks the asset <strong className="text-[#1A3A5C]">Ready</strong>.
            </HelpStep>
            <HelpStep n={4}>
              <strong className="text-[#1A3A5C]">Ready</strong> videos become available to link into Instagram
              posts (Content tab — required for Instagram) and LinkedIn posts (LinkedIn tab).
            </HelpStep>
            <HelpStep n={5}>
              You can also move an asset through statuses manually (Raw → In Editing → Ready → Posted) with the
              dropdown, without uploading a new file each time.
            </HelpStep>
          </HelpButton>
        </div>
        {error && <div className="mb-3 p-2 rounded-lg bg-red-100 border border-red-300 text-red-700 text-sm">{error}</div>}
        <div className="flex gap-3 items-center">
          <select value={brandId} onChange={(e) => setBrandId(e.target.value)} className="border border-slate-300 rounded-lg px-3 py-2 text-sm">
            {brands.map((b) => (
              <option key={b.id} value={b.id}>{b.name}</option>
            ))}
          </select>
          <input
            ref={fileInputRef}
            type="file"
            accept="video/mp4,video/quicktime,video/x-m4v"
            onChange={(e) => e.target.files?.[0] && handleRawUpload(e.target.files[0])}
            disabled={uploading || !brandId}
            className="text-sm"
          />
          {uploading && <span className="text-sm text-slate-500">Uploading…</span>}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
        {videoAssets.map((asset) => (
          <div key={asset.id} className="bg-white border-2 border-[#B8860B] rounded-xl p-4">
            <div className="flex justify-between items-start mb-2">
              <span className="text-xs font-medium text-slate-500">{brandName(asset.brand_id)}</span>
              <span className="flex items-center gap-1.5">
                {asset.approved_at && (
                  <span className="text-[10px] font-semibold uppercase tracking-wide px-2 py-0.5 rounded-full bg-green-100 text-green-700">Approved</span>
                )}
                <span className={`text-[10px] font-semibold uppercase tracking-wide px-2 py-0.5 rounded-full ${STATUS_STYLE[asset.status]}`}>
                  {STATUS_LABEL[asset.status]}
                </span>
              </span>
            </div>
            <p className="text-xs text-slate-400 mb-3 font-mono">
              {asset.series_part && <span className="font-sans font-semibold text-violet-700 mr-1">Part {asset.series_part} of 2 ·</span>}
              {asset.raw_path.split("/").pop()}
            </p>
            {asset.status === "failed" && asset.notes && (
              <p className="text-xs text-red-600 mb-2">{asset.notes}</p>
            )}

            <div className="flex gap-2 mb-2">
              <button
                onClick={() => togglePreview(asset, "raw")}
                disabled={previewLoading === `${asset.id}:raw` || asset.status === "generating"}
                className="text-xs font-medium text-sky-600 hover:underline disabled:opacity-50"
              >
                {previewLoading === `${asset.id}:raw`
                  ? "Loading…"
                  : previewUrls[`${asset.id}:raw`]
                    ? "Hide raw"
                    : "Preview raw"}
              </button>
              {asset.final_path && (
                <button
                  onClick={() => togglePreview(asset, "final")}
                  disabled={previewLoading === `${asset.id}:final`}
                  className="text-xs font-medium text-sky-600 hover:underline disabled:opacity-50"
                >
                  {previewLoading === `${asset.id}:final`
                    ? "Loading…"
                    : previewUrls[`${asset.id}:final`]
                      ? "Hide final"
                      : "Preview final"}
                </button>
              )}
            </div>
            {previewError[`${asset.id}:raw`] && (
              <p className="text-xs text-red-600 mb-2">{previewError[`${asset.id}:raw`]}</p>
            )}
            {previewError[`${asset.id}:final`] && (
              <p className="text-xs text-red-600 mb-2">{previewError[`${asset.id}:final`]}</p>
            )}
            {previewUrls[`${asset.id}:raw`] && (
              <video controls src={previewUrls[`${asset.id}:raw`]} className="w-full rounded-lg mb-3 bg-black" />
            )}
            {previewUrls[`${asset.id}:final`] && (
              <video controls src={previewUrls[`${asset.id}:final`]} className="w-full rounded-lg mb-3 bg-black" />
            )}

            {asset.status !== "ready" && asset.status !== "posted" && asset.status !== "generating" && (
              <div className="mb-2">
                <input
                  ref={(el) => { finalFileInputRef.current[asset.id] = el; }}
                  type="file"
                  accept="video/mp4,video/quicktime,video/x-m4v"
                  onChange={(e) => e.target.files?.[0] && handleFinalUpload(asset, e.target.files[0])}
                  className="text-xs w-full"
                />
                <p className="text-[11px] text-slate-400 mt-1">Upload finished edit to mark Ready</p>
              </div>
            )}

            {(asset.status === "ready" || asset.status === "posted") && (
              <button
                type="button"
                onClick={() => updateAsset(asset.id, { approved: !asset.approved_at })}
                className={`mb-2 w-full text-sm font-semibold rounded-lg px-3 py-2 ${
                  asset.approved_at ? "border border-green-600 text-green-700 hover:bg-green-50" : "bg-green-600 text-white hover:bg-green-700"
                }`}
              >
                {asset.approved_at ? "Approved ✓ (click to unapprove)" : asset.series_id ? "Approve this series (both parts)" : "Approve this video"}
              </button>
            )}

            {asset.status === "generating" ? (
              <p className="text-xs text-purple-600">Generating… (usually 2-4 min)</p>
            ) : (
              <select
                value={MANUAL_STATUSES.includes(asset.status) ? asset.status : "raw"}
                onChange={(e) => updateAsset(asset.id, { status: e.target.value as SocialVideoStatus })}
                className="w-full text-xs border border-slate-300 rounded-lg px-2 py-1.5"
              >
                {MANUAL_STATUSES.map((s) => (
                  <option key={s} value={s}>{STATUS_LABEL[s]}</option>
                ))}
              </select>
            )}
            {asset.status !== "generating" && (
              <button
                type="button"
                onClick={() => deleteAsset(asset.id)}
                disabled={deleting === asset.id}
                className="mt-2 w-full text-xs font-medium text-red-600 hover:text-red-700 disabled:opacity-50"
              >
                {deleting === asset.id ? "Deleting…" : "Delete video"}
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
