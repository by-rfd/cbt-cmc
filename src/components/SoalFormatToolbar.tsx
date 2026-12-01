import React from "react";
import { Bold, Italic, Underline } from "lucide-react";

interface SoalFormatToolbarProps {
  targetRef: React.RefObject<HTMLTextAreaElement | HTMLInputElement | null>;
  value: string;
  onChange: (nextValue: string) => void;
  compact?: boolean;
  label?: string;
}

type FormatKind = "B" | "I" | "U";

export default function SoalFormatToolbar({
  targetRef,
  value,
  onChange,
  compact = false,
  label,
}: SoalFormatToolbarProps) {
  const applyFormat = (kind: FormatKind) => {
    const openTag = `[[${kind}]]`;
    const closeTag = `[[/${kind}]]`;
    const el = targetRef.current;

    if (!el) {
      onChange(`${value || ""}${openTag}teks${closeTag}`);
      return;
    }

    const start = el.selectionStart ?? (value || "").length;
    const end = el.selectionEnd ?? (value || "").length;
    const current = value || "";
    const selected = current.slice(start, end);

    let nextValue = "";
    let nextSelStart = start;
    let nextSelEnd = end;

    if (selected) {
      // Toggle off if selection itself is already wrapped with this tag
      if (selected.startsWith(openTag) && selected.endsWith(closeTag) && selected.length >= openTag.length + closeTag.length) {
        const unwrapped = selected.slice(openTag.length, selected.length - closeTag.length);
        nextValue = current.slice(0, start) + unwrapped + current.slice(end);
        nextSelStart = start;
        nextSelEnd = start + unwrapped.length;
      } else if (
        start >= openTag.length &&
        current.slice(start - openTag.length, start) === openTag &&
        current.slice(end, end + closeTag.length) === closeTag
      ) {
        nextValue =
          current.slice(0, start - openTag.length) +
          selected +
          current.slice(end + closeTag.length);
        nextSelStart = start - openTag.length;
        nextSelEnd = nextSelStart + selected.length;
      } else {
        const wrapped = `${openTag}${selected}${closeTag}`;
        nextValue = current.slice(0, start) + wrapped + current.slice(end);
        nextSelStart = start + openTag.length;
        nextSelEnd = nextSelStart + selected.length;
      }
    } else {
      const placeholder = `${openTag}${closeTag}`;
      nextValue = current.slice(0, start) + placeholder + current.slice(end);
      nextSelStart = start + openTag.length;
      nextSelEnd = nextSelStart;
    }

    onChange(nextValue);

    requestAnimationFrame(() => {
      if (targetRef.current) {
        targetRef.current.focus();
        try {
          targetRef.current.setSelectionRange(nextSelStart, nextSelEnd);
        } catch {
          // ignore input types that disallow selection
        }
      }
    });
  };

  const btnCls = compact
    ? "px-1.5 py-0.5 text-[10px] rounded border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 cursor-pointer inline-flex items-center justify-center transition"
    : "px-2 py-1 text-xs rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 cursor-pointer inline-flex items-center gap-1 transition shadow-2xs";

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {label && <span className="text-[10px] font-bold text-slate-500 mr-0.5">{label}</span>}
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => applyFormat("B")}
        title="Tebal / Bold (blok teks lalu klik)"
        className={`${btnCls} font-black`}
      >
        <Bold size={compact ? 11 : 12} />
        {!compact && <span>Tebal</span>}
      </button>
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => applyFormat("I")}
        title="Miring / Italic (blok teks lalu klik)"
        className={`${btnCls} italic font-semibold`}
      >
        <Italic size={compact ? 11 : 12} />
        {!compact && <span>Miring</span>}
      </button>
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => applyFormat("U")}
        title="Garis Bawah / Underline (blok teks lalu klik)"
        className={`${btnCls} underline font-bold`}
      >
        <Underline size={compact ? 11 : 12} />
        {!compact && <span>Garis Bawah</span>}
      </button>
    </div>
  );
}
