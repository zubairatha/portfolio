"use client";
import { useEffect, useId, useRef, useState } from "react";

type Option = { value: string; label: string };
type Props = { label: string; value: string; options: Option[]; onChange: (value: string) => void; disabled?: boolean; className?: string };

/** Template-styled single-select: focus stays on the combobox, including keyboard search. */
export default function MotionSelect({ label, value, options, onChange, disabled, className = "" }: Props) {
  const id = useId(), root = useRef<HTMLDivElement>(null), trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false), [active, setActive] = useState(0), search = useRef({ text: "", at: 0 });
  const selected = Math.max(0, options.findIndex(option => option.value === value));
  const isOpen = open && !disabled;
  useEffect(() => {
    if (!isOpen) return;
    const dismiss = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [isOpen]);
  useEffect(() => {
    if (isOpen) root.current?.querySelector(`[data-option-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active, isOpen]);
  function choose(index: number) {
    if (!options[index]) return;
    onChange(options[index].value); setOpen(false); trigger.current?.focus();
  }
  return <div className={`motion-select ${className}`} ref={root} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}>
    <button ref={trigger} type="button" role="combobox" aria-label={label} aria-controls={`${id}-options`} aria-expanded={isOpen}
      aria-haspopup="listbox" aria-activedescendant={isOpen ? `${id}-option-${active}` : undefined} disabled={disabled || !options.length}
      className="motion-select-trigger" onClick={() => { setActive(selected); setOpen(!isOpen); }} onKeyDown={event => {
        if (["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) {
          event.preventDefault();
          if (!isOpen) { setActive(event.key === "End" ? options.length - 1 : event.key === "Home" ? 0 : selected); setOpen(true); }
          else setActive(index => event.key === "Home" ? 0 : event.key === "End" ? options.length - 1 : Math.max(0, Math.min(options.length - 1, index + (event.key === "ArrowDown" ? 1 : -1))));
        } else if (event.key === "Enter" || event.key === " ") {
          event.preventDefault(); if (isOpen) choose(active); else { setActive(selected); setOpen(true); }
        } else if (event.key === "Escape") { event.preventDefault(); setOpen(false); }
        else if (event.key === "Tab") setOpen(false);
        else if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
          const now = Date.now(), text = (now - search.current.at < 700 ? search.current.text : "") + event.key.toLowerCase();
          search.current = { text, at: now };
          const index = options.findIndex(option => option.label.toLowerCase().startsWith(text));
          if (index >= 0) { setActive(index); setOpen(true); }
        }
      }}><span>{options[selected]?.label ?? "No options"}</span><svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><path d="m3 4.5 3 3 3-3"/></svg></button>
    {isOpen && <ul id={`${id}-options`} role="listbox" aria-label={label} className="motion-select-menu">{options.map((option, index) => <li
      id={`${id}-option-${index}`} key={option.value} role="option" aria-selected={value === option.value} data-option-index={index}
      className={active === index ? "active" : ""} onPointerMove={() => setActive(index)} onPointerDown={event => event.preventDefault()} onClick={() => choose(index)}>
      <span>{option.label}</span><span className="motion-select-check" aria-hidden="true">{value === option.value ? "✓" : ""}</span>
    </li>)}</ul>}
  </div>;
}
