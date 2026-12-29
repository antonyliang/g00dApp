import { ChevronDown } from 'lucide-react';
import { type CSSProperties, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

export type DropdownOption = { label: string; value: string | number }

type DropdownProps = {
  value: string | number
  onChange: (v: string) => void
  options: DropdownOption[]
  label?: string
  className?: string
  size?: 'sm' | 'md'
  ariaLabel?: string
  fullWidth?: boolean
  prefix?: string
}

export function Dropdown({
  value,
  onChange,
  options,
  label,
  className = '',
  size = 'sm',
  ariaLabel,
  fullWidth = false,
  prefix,
}: DropdownProps) {
  const pad = size === 'md' ? 'px-3 py-2 text-sm' : 'px-2.5 py-1.5 text-[13px] leading-5'

  const [isOpen, setIsOpen] = useState(false)
  const dropdownRef = useRef<HTMLDivElement | null>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const [placement, setPlacement] = useState<CSSProperties | null>(null)

  const selectedLabel = useMemo(
    () => options.find(opt => String(opt.value) === String(value))?.label ?? '',
    [options, value]
  )

  // Close on outside click
  useEffect(() => {
    if (!isOpen) return
    const onDocClick = (e: MouseEvent) => {
      // Check if click is inside dropdown button OR inside the portal list
      if (
        dropdownRef.current && !dropdownRef.current.contains(e.target as Node) &&
        listRef.current && !listRef.current.contains(e.target as Node)
      ) {
        setIsOpen(false)
      }
    }
    document.addEventListener('mousedown', onDocClick)
    return () => document.removeEventListener('mousedown', onDocClick)
  }, [isOpen])

  // Update position
  useLayoutEffect(() => {
    if (isOpen && dropdownRef.current) {
      const updatePosition = () => {
        const rect = dropdownRef.current?.getBoundingClientRect()
        if (rect) {
          // The fixed session bar leaves less room below low chart controls.
          // Use the more spacious side when the full list cannot fit below.
          const below = window.innerHeight - rect.bottom
          const above = below < 300 && rect.top > below
          const right = window.innerWidth - rect.right
          const alignEnd = right < rect.left
          setPlacement({
            top: above ? undefined : rect.bottom + 4,
            bottom: above ? window.innerHeight - rect.top + 4 : undefined,
            left: alignEnd ? undefined : rect.left,
            right: alignEnd ? right : undefined,
            maxHeight: Math.max(0, Math.min(288, (above ? rect.top : below) - 12)),
            width: fullWidth ? rect.width : 'max-content',
            minWidth: fullWidth ? undefined : Math.max(192, rect.width),
            maxWidth: window.innerWidth - Math.min(rect.left, right) - 8,
          })
        }
      }
      updatePosition()
      window.addEventListener('resize', updatePosition)
      window.addEventListener('scroll', updatePosition, true)
      return () => {
        window.removeEventListener('resize', updatePosition)
        window.removeEventListener('scroll', updatePosition, true)
      }
    } else {
      setPlacement(null)
    }
  }, [isOpen, fullWidth])

  const openAndFocusFirst = () => {
    setIsOpen(true)
    // Focus first option after menu renders
    setTimeout(() => {
      const first = listRef.current?.querySelector<HTMLLIElement>('li[role="option"]')
      first?.focus()
    }, 0)
  }

  const handleSelect = (val: string | number) => {
    dropdownRef.current?.querySelector('button')?.focus()
    onChange(String(val))
    setIsOpen(false)
  }

  return (
    <div
      className={`inline-flex items-center gap-2 text-secondary ${size === 'md' ? 'text-sm' : 'text-xs'} ${fullWidth ? 'w-full' : ''
        }`}
    >
      {label && <span className="select-none">{label}</span>}
      <div ref={dropdownRef} className={`relative ${fullWidth ? 'flex-1' : ''}`}>
        <button
          type="button"
          aria-label={ariaLabel || label}
          aria-expanded={isOpen}
          aria-haspopup="listbox"
          className={`flex items-center justify-between ${pad} rounded-lg bg-surface-2 border border-primary text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus hover:bg-hover w-full ${className}`}
          onClick={() => setIsOpen(v => !v)}
          onKeyDown={e => {
            if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
              e.preventDefault()
              openAndFocusFirst()
            }
          }}
        >
          <span className="truncate">{prefix}{selectedLabel || 'Select...'}</span>
          <ChevronDown className="ml-2 shrink-0 h-4 w-4 text-secondary" aria-hidden />
        </button>

        {isOpen && placement && createPortal(
          <div ref={listRef} className="fixed z-[60] rounded-lg bg-surface-2 border border-primary shadow-lg overflow-auto" style={placement}>
            <ul role="listbox" aria-label={ariaLabel || label} className="p-1 text-[13px] leading-5">
              {options.length === 0 && (
                <li className="px-2 py-1 text-secondary select-none">No options</li>
              )}
              {options.map(opt => {
                const isSelected = String(opt.value) === String(value)
                return (
                  <li
                    key={String(opt.value)}
                    tabIndex={0}
                    role="option"
                    aria-selected={isSelected}
                    className={`px-2 py-1.5 rounded-md cursor-pointer break-words focus-visible:outline-offset-[-2px] ${isSelected
                      ? 'bg-accent text-on-accent font-medium'
                      : 'text-primary hover:bg-hover focus:bg-hover'
                      }`}
                    onClick={() => handleSelect(opt.value)}
                    onKeyDown={e => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault()
                        handleSelect(opt.value)
                      } else if (e.key === 'ArrowDown') {
                        e.preventDefault()
                          ; (e.currentTarget.nextElementSibling as HTMLElement | null)?.focus()
                      } else if (e.key === 'ArrowUp') {
                        e.preventDefault()
                        const prev = e.currentTarget.previousElementSibling as HTMLElement | null
                        if (prev) prev.focus()
                        else
                          (dropdownRef.current?.querySelector('button') as HTMLButtonElement | null)?.focus()
                      } else if (e.key === 'Escape') {
                        e.preventDefault()
                        setIsOpen(false)
                        dropdownRef.current?.querySelector('button')?.focus()
                      }
                    }}
                  >
                    {opt.label}
                  </li>
                )
              })}
            </ul>
          </div>,
          document.body
        )}
      </div>
    </div>
  )
}
