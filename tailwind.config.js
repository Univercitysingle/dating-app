/** @type {import('tailwindcss').Config} */
module.exports = {
  // The app toggles the `dark` class on <html> from ThemeContext.
  // Tailwind must use class-based dark mode rather than OS media preference.
  darkMode: 'class',
  content: [
    "./src/**/*.{js,jsx,ts,tsx}",
    "./public/index.html"
  ],
  theme: {
    extend: {
      colors: {
        primary: {
          light: '#e22b2b',
          DEFAULT: '#d40000',
          dark: '#a90000',
        },
        secondary: {
          light: '#4b5359',
          DEFAULT: '#252a2e',
          dark: '#111315',
        },
        accent: {
          light: '#fffefa',
          DEFAULT: '#f5f3ef',
          dark: '#d8d4cc',
        },
        neutral: {
          50: '#fffefa',
          100: '#f5f3ef',
          200: '#e9e6df',
          300: '#d8d4cc',
          400: '#b9b5ad',
          500: '#687178',
          600: '#4b5359',
          700: '#353b40',
          800: '#252a2e',
          900: '#111315',
        },
      },
      purple: { 50: '#f5f3ef', 100: '#e9e6df', 200: '#d8d4cc', 300: '#b9b5ad', 400: '#687178', 500: '#4b5359', 600: '#353b40', 700: '#252a2e', 800: '#191c1f', 900: '#111315' },
      violet: { 50: '#f5f3ef', 100: '#e9e6df', 200: '#d8d4cc', 300: '#b9b5ad', 400: '#687178', 500: '#4b5359', 600: '#353b40', 700: '#252a2e', 800: '#191c1f', 900: '#111315' },
      indigo: { 50: '#f5f3ef', 100: '#e9e6df', 200: '#d8d4cc', 300: '#b9b5ad', 400: '#687178', 500: '#4b5359', 600: '#353b40', 700: '#252a2e', 800: '#191c1f', 900: '#111315' },
      fuchsia: { 50: '#fff5f5', 100: '#ffe5e5', 200: '#ffcaca', 300: '#ff9999', 400: '#e22b2b', 500: '#d40000', 600: '#c00000', 700: '#a90000', 800: '#850000', 900: '#5c0000' },
      rose: { 50: '#fff5f5', 100: '#ffe5e5', 200: '#ffcaca', 300: '#ff9999', 400: '#e22b2b', 500: '#d40000', 600: '#c00000', 700: '#a90000', 800: '#850000', 900: '#5c0000' },
      pink: { 50: '#fff5f5', 100: '#ffe5e5', 200: '#ffcaca', 300: '#ff9999', 400: '#e22b2b', 500: '#d40000', 600: '#c00000', 700: '#a90000', 800: '#850000', 900: '#5c0000' },
      carbon: { 50: '#f5f3ef', 100: '#e9e6df', 200: '#d8d4cc', 300: '#b9b5ad', 400: '#687178', 500: '#4b5359', 600: '#353b40', 700: '#252a2e', 800: '#191c1f', 900: '#111315' },
      pearl: { 50: '#fffefa', 100: '#f5f3ef', 200: '#e9e6df', 300: '#d8d4cc' },
      rosso: { 500: '#d40000', 600: '#c00000', 700: '#a90000' },
      boxShadow: {
        'card': '0 10px 25px -5px rgba(0, 0, 0, 0.1), 0 8px 10px -6px rgba(0, 0, 0, 0.1)',
        'button': '0 4px 14px 0 rgba(169, 0, 0, 0.22)',
      }
    },
  },
  plugins: [
    require('@tailwindcss/forms'),
  ],
}
