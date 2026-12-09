/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: [
          "Inter",
          "ui-sans-serif",
          "system-ui",
          "-apple-system",
          "BlinkMacSystemFont",
          "Segoe UI",
          "Roboto",
          "sans-serif",
        ],
      },
      keyframes: {
        "orb-breathe": {
          "0%, 100%": { transform: "scale(1)", opacity: "0.92" },
          "50%": { transform: "scale(1.04)", opacity: "1" },
        },
        "orb-ripple": {
          "0%": { transform: "scale(0.95)", opacity: "0.6" },
          "100%": { transform: "scale(1.55)", opacity: "0" },
        },
        "orb-spin-slow": {
          "0%": { transform: "rotate(0deg)" },
          "100%": { transform: "rotate(360deg)" },
        },
        "wave-bar": {
          "0%, 100%": { transform: "scaleY(0.35)" },
          "50%": { transform: "scaleY(1)" },
        },
      },
      animation: {
        "orb-breathe": "orb-breathe 3.6s ease-in-out infinite",
        "orb-ripple": "orb-ripple 2.1s cubic-bezier(0.22, 1, 0.36, 1) infinite",
        "orb-ripple-delayed": "orb-ripple 2.1s cubic-bezier(0.22, 1, 0.36, 1) 0.7s infinite",
        "orb-spin-slow": "orb-spin-slow 7s linear infinite",
        "wave-bar": "wave-bar 0.9s ease-in-out infinite",
      },
    },
  },
  plugins: [],
};
