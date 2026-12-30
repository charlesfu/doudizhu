/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        felt: {
          light: '#166534',
          DEFAULT: '#0f4c29',
          dark: '#072a16',
          rim: '#3b2514',
        },
        gold: {
          light: '#fde68a',
          DEFAULT: '#f59e0b',
          dark: '#b45309',
        },
      },
      boxShadow: {
        card: '0 4px 10px rgba(0, 0, 0, 0.35), 0 1px 2px rgba(0, 0, 0, 0.25)',
        'card-selected': '0 10px 22px rgba(250, 204, 21, 0.45), 0 2px 6px rgba(0, 0, 0, 0.35)',
      },
    },
  },
  plugins: [],
};
