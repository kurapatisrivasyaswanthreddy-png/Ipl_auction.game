/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: '#101019',
        surface: '#171725',
        card: '#202027',
        line: '#2A2A36',
        muted: '#92929F',
        accent: {
          green: '#35D987',
          yellow: '#FFBF24',
          blue: '#60A5FA',
          purple: '#A78BFA',
          orange: '#F97316',
        },
      },
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
