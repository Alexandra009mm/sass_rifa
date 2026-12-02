"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";

interface CopyLinkButtonProps {
  slug: string;
}

export function CopyLinkButton({ slug }: CopyLinkButtonProps) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    const url = `${origin}/r/${slug}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  }

  return (
    <button
      type="button"
      onClick={handleCopy}
      className="inline-flex min-h-11 items-center gap-2 rounded-full border border-brand-border-strong bg-brand-surface px-4 py-2 text-xs font-semibold text-brand-ink transition-colors hover:bg-brand-sage-soft"
    >
      {copied ? (
        <>
          <Check className="h-4 w-4 text-[#27471f]" aria-hidden="true" />
          Enlace copiado
        </>
      ) : (
        <>
          <Copy className="h-4 w-4" aria-hidden="true" />
          Copiar enlace público
        </>
      )}
    </button>
  );
}
