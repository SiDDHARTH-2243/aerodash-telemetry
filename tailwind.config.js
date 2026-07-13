/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: "class",
  theme: {
    extend: {
      colors: {
        "aerospace-orange": "#FF4500",
        "surface": "#121212",
        "border": "#2A2A2A",
        "on-surface-variant": "#8e9192",
        "primary": "#ffffff",
        "background": "#0A0A0A",
      },
      borderRadius: {
        "2xl": "1rem",
      },
      fontFamily: {
        inter: ["Inter", "sans-serif"],
        mono: ["'Courier New'", "monospace"],
      },
    },
  },
  plugins: [],
};
