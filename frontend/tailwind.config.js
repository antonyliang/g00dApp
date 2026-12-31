// Theme colours are CSS variables, so Tailwind can only apply an opacity modifier
// (bg-accent/20) if the token says where the alpha goes.
const token = name => `color-mix(in srgb, var(${name}) calc(<alpha-value> * 100%), transparent)`

/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}"
  ],
  theme: {
    extend: {
      textColor: {
        primary: token('--text-primary'),
        secondary: token('--text-secondary'),
        tertiary: token('--text-tertiary'),
        muted: token('--text-muted'),
        accent: token('--accent-primary'),
        'accent-light': token('--accent-light'),
        success: token('--success'),
        warning: token('--warning'),
        danger: token('--error'),
        streak: token('--streak'),
        contrast: token('--chart-contrast'),
        'on-accent': token('--text-on-accent'),
      },
      backgroundColor: {
        primary: token('--bg-primary'),
        surface: token('--bg-primary'),
        'surface-2': token('--bg-secondary'),
        'surface-3': token('--bg-tertiary'),
        hover: token('--bg-hover'),
        accent: token('--accent-primary'),
        'accent-light': token('--accent-light'),
        success: token('--success'),
        warning: token('--warning'),
        danger: token('--error'),
        streak: token('--streak'),
        'border-primary': token('--border-primary'),
        'border-secondary': token('--border-secondary'),
      },
      borderColor: {
        primary: token('--border-primary'),
        secondary: token('--border-secondary'),
        accent: token('--accent-primary'),
        'accent-light': token('--accent-light'),
        success: token('--success'),
        warning: token('--warning'),
        danger: token('--error'),
        streak: token('--streak'),
      },
      ringColor: {
        focus: token('--focus-ring'),
        accent: token('--accent-primary'),
        primary: token('--border-primary'),
      },
      accentColor: {
        primary: token('--accent-primary'),
        success: token('--success'),
        warning: token('--warning'),
        danger: token('--error'),
        streak: token('--streak'),
      },
      divideColor: {
        primary: token('--border-primary'),
        secondary: token('--border-secondary'),
      },
      fontFamily: {
        sans: ['var(--font-body)', 'sans-serif'],
        mono: ['var(--font-mono)', 'monospace'],
      },
    },
  },
  plugins: [],
}
