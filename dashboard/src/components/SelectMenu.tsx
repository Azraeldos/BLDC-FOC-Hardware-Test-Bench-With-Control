import { useEffect, useId, useRef, useState } from 'react'

interface SelectOption<T extends string | number> {
  value: T
  label: string
}

interface Props<T extends string | number> {
  value: T
  options: Array<SelectOption<T>>
  onChange: (value: T) => void
  className?: string
  disabled?: boolean
  'aria-label'?: string
}

export function SelectMenu<T extends string | number>({
  value,
  options,
  onChange,
  className = '',
  disabled = false,
  'aria-label': ariaLabel,
}: Props<T>) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const listId = useId()
  const selected = options.find((o) => o.value === value)

  useEffect(() => {
    if (!open) return
    const onDoc = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onDoc)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDoc)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <div ref={rootRef} className={`relative inline-block ${className}`}>
      <button
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        disabled={disabled}
        className="flex w-full items-center justify-between gap-2 rounded border border-[var(--border)] bg-[var(--bg)] px-2 py-1.5 text-left text-[var(--text)]"
        onClick={() => setOpen((v) => !v)}
      >
        <span>{selected?.label ?? String(value)}</span>
        <span className="text-[var(--muted)]" aria-hidden>
          ▾
        </span>
      </button>

      {open && (
        <ul
          id={listId}
          role="listbox"
          className="absolute z-20 mt-1 max-h-56 w-full min-w-[8rem] overflow-auto rounded border border-[var(--border)] bg-[var(--panel)] py-1 shadow-lg"
        >
          {options.map((opt) => {
            const active = opt.value === value
            return (
              <li key={String(opt.value)} role="option" aria-selected={active}>
                <button
                  type="button"
                  className={`block w-full px-3 py-1.5 text-left text-sm hover:bg-[var(--accent)]/25 ${
                    active ? 'bg-[var(--accent)]/40 text-white' : 'text-[var(--text)]'
                  }`}
                  onClick={() => {
                    onChange(opt.value)
                    setOpen(false)
                  }}
                >
                  {opt.label}
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
