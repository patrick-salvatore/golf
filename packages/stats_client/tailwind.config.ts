import type { Config } from 'tailwindcss';

const config: Config = {
  darkMode: 'class',
  content: [
    './index.html',
    './src/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        ch: {
          canvas: 'rgb(var(--ch-canvas) / <alpha-value>)',
          surface: 'rgb(var(--ch-surface) / <alpha-value>)',
          raised: 'rgb(var(--ch-surface-raised) / <alpha-value>)',
          inset: 'rgb(var(--ch-surface-inset) / <alpha-value>)',
          border: 'rgb(var(--ch-border) / <alpha-value>)',
          'border-strong': 'rgb(var(--ch-border-strong) / <alpha-value>)',
          ink: 'rgb(var(--ch-ink) / <alpha-value>)',
          muted: 'rgb(var(--ch-ink-muted) / <alpha-value>)',
          subtle: 'rgb(var(--ch-ink-subtle) / <alpha-value>)',
          gold: 'rgb(var(--ch-gold) / <alpha-value>)',
          'gold-deep': 'rgb(var(--ch-gold-deep) / <alpha-value>)',
          'gold-ink': 'rgb(var(--ch-gold-ink) / <alpha-value>)',
          turf: 'rgb(var(--ch-turf) / <alpha-value>)',
          'turf-deep': 'rgb(var(--ch-turf-deep) / <alpha-value>)',
          'turf-ink': 'rgb(var(--ch-turf-ink) / <alpha-value>)',
          coral: 'rgb(var(--ch-coral) / <alpha-value>)',
          'coral-deep': 'rgb(var(--ch-coral-deep) / <alpha-value>)',
          'coral-ink': 'rgb(var(--ch-coral-ink) / <alpha-value>)',
          azalea: 'rgb(var(--ch-azalea) / <alpha-value>)',
          'azalea-deep': 'rgb(var(--ch-azalea-deep) / <alpha-value>)',
          'azalea-ink': 'rgb(var(--ch-azalea-ink) / <alpha-value>)',
          sky: 'rgb(var(--ch-sky) / <alpha-value>)',
          'sky-deep': 'rgb(var(--ch-sky-deep) / <alpha-value>)',
          'sky-ink': 'rgb(var(--ch-sky-ink) / <alpha-value>)',
          violet: 'rgb(var(--ch-violet) / <alpha-value>)',
          'violet-deep': 'rgb(var(--ch-violet-deep) / <alpha-value>)',
          'violet-ink': 'rgb(var(--ch-violet-ink) / <alpha-value>)',
        },
        golf: {
          dark: 'rgb(var(--ch-canvas) / <alpha-value>)',
          surface: 'rgb(var(--ch-surface) / <alpha-value>)',
          accent: 'rgb(var(--ch-turf) / <alpha-value>)',
          highlight: 'rgb(var(--ch-gold) / <alpha-value>)',
          text: 'rgb(var(--ch-ink) / <alpha-value>)',
          muted: 'rgb(var(--ch-ink-muted) / <alpha-value>)',
        },
        primary: {
          DEFAULT: 'hsl(var(--primary))',
          foreground: 'hsl(var(--primary-foreground))',
          background: 'hsl(var(--primary-background))',
        },
        background: 'hsl(var(--background))',
        foreground: 'hsl(var(--foreground))',
        card: {
          DEFAULT: 'hsl(var(--card))',
          foreground: 'hsl(var(--card-foreground))',
        },
        popover: {
          DEFAULT: 'hsl(var(--popover))',
          foreground: 'hsl(var(--popover-foreground))',
        },
        secondary: {
          DEFAULT: 'hsl(var(--secondary))',
          foreground: 'hsl(var(--secondary-foreground))',
        },
        muted: {
          DEFAULT: 'hsl(var(--muted))',
          foreground: 'hsl(var(--muted-foreground))',
        },
        accent: {
          DEFAULT: 'hsl(var(--accent))',
          foreground: 'hsl(var(--accent-foreground))',
        },
        destructive: {
          DEFAULT: 'hsl(var(--destructive))',
          foreground: 'hsl(var(--destructive-foreground))',
          background: 'hsla(var(--destructive-background))',
        },
        success: {
          DEFAULT: 'hsl(var(--success))',
          foreground: 'hsl(var(--success-foreground))',
        },
        border: {
          DEFAULT: 'hsl(var(--border))',
          primary: 'hsla(var(--border-primary))',
        },
        input: 'hsl(var(--input))',
        ring: 'hsl(var(--ring))',
        chart: {
          '1': 'hsl(var(--chart-1))',
          '2': 'hsl(var(--chart-2))',
          '3': 'hsl(var(--chart-3))',
          '4': 'hsl(var(--chart-4))',
          '5': 'hsl(var(--chart-5))',
        },
        subtitle: 'hsl(var(--subtitle))',
        subtext: 'hsl(var(--subtext))',
        sidebar: {
          DEFAULT: 'hsl(var(--sidebar-background))',
          foreground: 'hsl(var(--sidebar-foreground))',
          primary: 'hsl(var(--sidebar-primary))',
          'primary-foreground': 'hsl(var(--sidebar-primary-foreground))',
          accent: 'hsl(var(--sidebar-accent))',
          'accent-foreground': 'hsl(var(--sidebar-accent-foreground))',
          border: 'hsl(var(--sidebar-border))',
          ring: 'hsl(var(--sidebar-ring))',
        },
      },
      gridTemplaceColumns: {
        '100': 'grid-template-columns: repeat(100, minmax(0, 1fr));',
      },
      borderRadius: {
        lg: 'var(--radius)',
        md: 'calc(var(--radius) - 2px)',
        sm: 'calc(var(--radius) - 4px)',
      },
      borderWidth: {
        '1': 'thin',
      },
      fontFamily: {
        display: ['"Bricolage Grotesque"', 'Inter', 'system-ui', 'sans-serif'],
        sans: ['Inter', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'monospace'],
      },
      keyframes: {
        'accordion-down': {
          from: {
            height: '0',
          },
          to: {
            height: 'var(--radix-accordion-content-height)',
          },
        },
        'accordion-up': {
          from: {
            height: 'var(--radix-accordion-content-height)',
          },
          to: {
            height: '0',
          },
        },
      },
      animation: {
        'accordion-down': 'accordion-down 0.2s ease-out',
        'accordion-up': 'accordion-up 0.2s ease-out',
      },
    },
  },
  plugins: [require('tailwindcss-animate')],
};

export const purpleHexColor = '#4457fe';

export default config;
