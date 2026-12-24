/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        gray: { 50: '#f8f9ff', 100: '#eff4ff', 200: '#c4c5d7', 300: '#a4a7b9', 400: '#737687', 500: '#5c6070', 600: '#434655', 700: '#263348', 800: '#142338', 900: '#0b1c30' },
        slate: { 50: '#f8f9ff', 100: '#eff4ff', 200: '#c4c5d7', 300: '#a4a7b9', 400: '#737687', 500: '#5c6070', 600: '#434655', 700: '#263348', 800: '#142338', 900: '#0b1c30' },
        blue: { 50: '#eff4ff', 100: '#e5eeff', 200: '#c4d7ff', 500: '#1d4ed8', 600: '#0037b0', 700: '#00308f' },
        orange: { 50: '#fff4ec', 100: '#ffe8d8', 500: '#a73a00', 600: '#a73a00', 700: '#873000' },
        primary: {
          50: '#fff7ed',
          100: '#ffedd5',
          200: '#fed7aa',
          300: '#fdba74',
          400: '#fb923c',
          500: '#f97316',
          600: '#ea580c',
          700: '#c2410c',
          800: '#9a3412',
          900: '#7c2d12',
        }
      },
      fontFamily: {
        sans: ['-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'Roboto', 'sans-serif'],
      },
      maxWidth: {
        'mobile': '414px'
      }
    },
  },
  plugins: [],
}
