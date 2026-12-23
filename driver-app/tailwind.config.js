/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        brand: { 50: '#fff4ed', 100: '#ffdfcb', 200: '#f3bd97', 300: '#dc9164', 400: '#bd551e', 500: '#aa3900', 600: '#aa3900', 700: '#8b2e00', 800: '#702700', 900: '#542000' },
        surface: { 50: '#f8f9ff', 100: '#eff4ff', 200: '#c4c5d7', 300: '#acafc3', 400: '#717588', 500: '#626475', 600: '#434655', 700: '#303747', 800: '#0b1c30', 900: '#0b1c30', 950: '#081522' },
        primary: { 500: '#aa3900', 600: '#aa3900', 700: '#8b2e00' }
      }
    },
  },
  plugins: [],
}
