// src/components/common/RichTextEditor.tsx
import {
  BackspaceIcon, BoldIcon, ItalicIcon, ListBulletIcon,
  NumberedListIcon, UnderlineIcon,
} from "@heroicons/react/24/outline";
import clsx from "clsx";
import React, { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui";
import { hasRichTextContent, sanitizeRichText } from "@/utils/sanitizeRichText";

interface RichTextEditorProps {
  value: string;
  onChange: (html: string) => void;
  placeholder?: string;
  minHeight?: number;
  disabled?: boolean;
}

const TOOLS = [
  { cmd: "bold", Icon: BoldIcon, title: "Bold" },
  { cmd: "italic", Icon: ItalicIcon, title: "Italic" },
  { cmd: "underline", Icon: UnderlineIcon, title: "Underline" },
  { cmd: "insertUnorderedList", Icon: ListBulletIcon, title: "Bullet list" },
  { cmd: "insertOrderedList", Icon: NumberedListIcon, title: "Numbered list" },
  { cmd: "removeFormat", Icon: BackspaceIcon, title: "Clear formatting" },
];

export default function RichTextEditor({
  value,
  onChange,
  placeholder = "Type here...",
  minHeight = 140,
  disabled = false,
}: RichTextEditorProps) {
  const ref = useRef<HTMLDivElement>(null);
  const lastEmitted = useRef<string>("");
  const [empty, setEmpty] = useState(!hasRichTextContent(value));

  // Load outside changes (e.g. API data) without moving the cursor while typing
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if ((value || "") !== lastEmitted.current) {
      el.innerHTML = sanitizeRichText(value || "");
      lastEmitted.current = value || "";
    }
    setEmpty(!hasRichTextContent(value));
  }, [value]);

  const emit = () => {
    const el = ref.current;
    if (!el) return;
    const raw = el.innerHTML;
    const has = hasRichTextContent(raw);
    const clean = has ? sanitizeRichText(raw) : "";
    lastEmitted.current = clean;
    setEmpty(!has);
    onChange(clean);
  };

  const run = (cmd: string) => {
    if (disabled) return;
    ref.current?.focus();
    document.execCommand(cmd, false);
    emit();
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    e.preventDefault();
    const text = e.clipboardData.getData("text/plain");
    document.execCommand("insertText", false, text);
  };

  return (
    <div className={clsx(
      "overflow-hidden rounded-lg border border-gray-300 bg-white dark:border-dark-500 dark:bg-dark-800",
      disabled && "opacity-60",
    )}>
      <style>{`
        .rte-area ul { list-style: disc; margin: 4px 0 4px 20px; padding: 0; }
        .rte-area ol { list-style: decimal; margin: 4px 0 4px 20px; padding: 0; }
        .rte-area p, .rte-area div { margin: 0; }
      `}</style>

      <div className="flex items-center gap-1 border-b border-gray-200 bg-gray-50 px-2 py-1.5 dark:border-dark-500 dark:bg-dark-700">
        {TOOLS.map(({ cmd, Icon, title }) => (
          <Button
            key={cmd}
            type="button"
            isIcon
            variant="flat"
            className="size-8 rounded"
            title={title}
            disabled={disabled}
            onMouseDown={(e: React.MouseEvent) => {
              e.preventDefault(); // keep the text selection
              run(cmd);
            }}
          >
            <Icon className="size-4" />
          </Button>
        ))}
      </div>

      <div className="relative">
        {empty && (
          <div className="pointer-events-none absolute left-3 top-2 select-none text-sm text-gray-400">
            {placeholder}
          </div>
        )}
        <div
          ref={ref}
          contentEditable={!disabled}
          suppressContentEditableWarning
          onInput={emit}
          onBlur={emit}
          onPaste={handlePaste}
          className="rte-area px-3 py-2 text-sm text-gray-800 focus:outline-none dark:text-dark-100"
          style={{ minHeight }}
        />
      </div>
    </div>
  );
}
