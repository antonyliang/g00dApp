import type { ButtonHTMLAttributes } from 'react';

type Variant = 'primary' | 'secondary' | 'ghost' | 'accent' | 'danger'
type Size = 'sm' | 'md'

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size }

export function Button({
  variant = 'secondary',
  size = 'sm',
  className = '',
  children,
  ...rest
}: ButtonProps) {
  const base = 'inline-flex items-center justify-center gap-1.5 rounded-lg font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed'
  const pad = size === 'md' ? 'px-4 py-2 text-sm' : 'px-3 py-1.5 text-[13px] leading-5'
  const styles: Record<Variant, string> = {
    primary: 'bg-[var(--shell-bg)] border border-[var(--shell-border)] text-[var(--shell-text)] hover:brightness-125',
    secondary: 'bg-surface-2 border border-primary text-primary hover:bg-hover hover:border-secondary',
    ghost: 'bg-transparent border border-transparent text-primary hover:bg-surface-3 hover:border-primary',
    accent: 'bg-[var(--shell-accent)] text-[var(--shell-on-accent)] hover:brightness-105',
    danger: 'bg-danger text-[var(--text-on-danger)] hover:brightness-105',
  }
  const cls = `${base} ${pad} ${styles[variant]} ${className}`
  return (
    <button className={cls} {...rest}>
      {children}
    </button>
  )
}
