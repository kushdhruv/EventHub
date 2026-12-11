import type { Config } from 'tailwindcss';

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      colors: {
        canvas: '#FAF9F6',
        pine: {
          DEFAULT: '#0E5A47',
          hover: '#0A4637',
          soft: '#ECF5F2',
        },
        signal: {
          DEFAULT: '#C84B31',
          soft: '#FDF2EF',
        },
      },
    },
  },
  plugins: [],
} satisfies Config;
