/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx,ts,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"IBM Plex Sans"', 'system-ui', 'sans-serif'],
        display: ['"Space Grotesk"', 'system-ui', 'sans-serif']
      },
      colors: {
        ink: {
          950: "#06111c",
          900: "#0b1726",
          800: "#122033"
        },
        signal: {
          red: "#ff4d4d",
          amber: "#ffb347",
          teal: "#39d0c3",
          lime: "#a7f542"
        }
      },
      boxShadow: {
        glow: "0 0 0 1px rgba(255,255,255,0.06), 0 24px 80px rgba(0,0,0,0.45)"
      },
      animation: {
        rise: "rise 0.45s ease-out both",
        drift: "drift 16s ease-in-out infinite"
      },
      keyframes: {
        rise: {
          "0%": { opacity: 0, transform: "translateY(10px) scale(0.98)" },
          "100%": { opacity: 1, transform: "translateY(0) scale(1)" }
        },
        drift: {
          "0%,100%": { transform: "translate3d(0,0,0)" },
          "50%": { transform: "translate3d(0,-12px,0)" }
        }
      }
    }
  },
  plugins: []
};
