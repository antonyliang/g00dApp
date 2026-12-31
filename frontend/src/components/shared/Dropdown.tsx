import { ChevronDown } from 'lucide-react';
import { type CSSProperties, type RefObject, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { filterAndSortOptions } from '../../lib/searchOptions'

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
  /** Adds a search field above the options, which are then listed alphabetically or by best match. */
  searchable?: boolean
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
  searchable = false,
}: DropdownProps) {
  const pad = size === 'md' ? 'px-3 py-2 text-sm' : 'px-2.5 py-1.5 text-[13px] leading-5'

  const [isOpen, setIsOpen] = useState(false)
  const dropdownRef = useRef<HTMLDivElement | null>(null)
  const popupRef = useRef<HTMLDivElement>(null)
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
        popupRef.current && !popupRef.current.contains(e.target as Node)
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
            minWidth: fullWidth ? undefined : Math.max(searchable ? 256 : 192, rect.width),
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
  }, [isOpen, fullWidth, searchable])

  const focusTrigger = () => dropdownRef.current?.querySelector('button')?.focus()

  const openAndFocusFirst = () => {
    setIsOpen(true)
    // Focus the search field or first option after the popup renders
    setTimeout(() => popupRef.current?.querySelector<HTMLElement>('input, li[role="option"]')?.focus(), 0)
  }

  const handleSelect = (val: string | number) => {
    focusTrigger()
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
          <DropdownPopup popupRef={popupRef} placement={placement} options={options} value={value} searchable={searchable}
            name={ariaLabel || label} pad={pad} onSelect={handleSelect} onLeave={focusTrigger}
            onDismiss={() => { setIsOpen(false); focusTrigger() }} />,
          document.body
        )}
      </div>
    </div>
  )
}

type DropdownPopupProps = {
  popupRef: RefObject<HTMLDivElement>
  placement: CSSProperties
  options: DropdownOption[]
  value: string | number
  searchable: boolean
  name?: string
  pad: string
  onSelect: (value: string | number) => void
  /** Moving up past the first control. */
  onLeave: () => void
  onDismiss: () => void
}

/** Mounted only while open, so each opening starts with an empty search. */
function DropdownPopup({ popupRef, placement, options, value, searchable, name, pad, onSelect, onLeave, onDismiss }: DropdownPopupProps) {
  const [search, setSearch] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  const listed = useMemo(() => searchable ? filterAndSortOptions(options, search) : options, [searchable, options, search])

  return (
    <div ref={popupRef} className="fixed z-[60] flex flex-col rounded-lg bg-surface-2 border border-primary shadow-lg overflow-hidden" style={placement}>
      {searchable && (
        <input
          ref={inputRef}
          autoFocus
          type="text"
          className={`shrink-0 rounded-t-lg border-b border-primary bg-surface-2 ${pad} text-primary focus:outline-none focus:ring-2 focus:ring-inset focus:ring-accent/50`}
          placeholder="Search..."
          aria-label={`Search ${name ?? ''}`.trim()}
          value={search}
          onChange={e => setSearch(e.target.value)}
          onKeyDown={e => {
            if ((e.key === 'ArrowDown' || e.key === 'Tab') && listed.length > 0) {
              e.preventDefault()
              popupRef.current?.querySelector<HTMLElement>('li[role="option"]')?.focus()
            } else if (e.key === 'Escape') {
              e.preventDefault()
              onDismiss()
            }
          }}
        />
      )}
      <ul role="listbox" aria-label={name} className="min-h-0 overflow-auto p-1 text-[13px] leading-5">
        {listed.length === 0 && (
          <li className="px-2 py-1 text-secondary select-none">No options</li>
        )}
        {listed.map(opt => {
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
              onClick={() => onSelect(opt.value)}
              onKeyDown={e => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  onSelect(opt.value)
                } else if (e.key === 'ArrowDown') {
                  e.preventDefault()
                    ; (e.currentTarget.nextElementSibling as HTMLElement | null)?.focus()
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault()
                  const prev = e.currentTarget.previousElementSibling as HTMLElement | null
                  if (prev) prev.focus()
                  else if (searchable) inputRef.current?.focus()
                  else onLeave()
                } else if (e.key === 'Escape') {
                  e.preventDefault()
                  onDismiss()
                }
              }}
            >
              {opt.label}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
