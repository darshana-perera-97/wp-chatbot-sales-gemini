/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./src/**/*.{js,jsx,ts,tsx}", "./public/index.html"],
  theme: {
    extend: {
      fontFamily: {
        sans: [
          "Inter",
          "ui-sans-serif",
          "system-ui",
          "-apple-system",
          "Segoe UI",
          "Roboto",
          "sans-serif"
        ]
      },
      colors: {
        slate: {
          925: "#0f172a",
          850: "#151f32"
        }
      },
      boxShadow: {
        soft:
          "0 4px 24px -4px rgba(15, 23, 42, 0.07), 0 2px 8px -2px rgba(15, 23, 42, 0.04)",
        card:
          "0 1px 2px rgba(15, 23, 42, 0.04), 0 12px 40px -12px rgba(15, 23, 42, 0.12)",
        glow: "0 0 0 1px rgba(99, 102, 241, 0.06), 0 8px 32px -8px rgba(99, 102, 241, 0.25)"
      },
      borderRadius: {
        "3xl": "1.25rem",
        "4xl": "1.75rem"
      },
      backgroundImage: {
        "gradient-login-side":
          "linear-gradient(155deg, #dbeafe 0%, #e0f2fe 18%, #e0e7ff 42%, #ede9fe 68%, #f3e8ff 92%, #faf5ff 100%)",
        "gradient-premium":
          "linear-gradient(135deg, #4f46e5 0%, #7c3aed 45%, #6366f1 100%)",
        "gradient-subtle":
          "radial-gradient(ellipse 80% 50% at 50% -20%, rgba(99, 102, 241, 0.15), transparent)",
        "mesh-light":
          "radial-gradient(at 0% 0%, rgba(99, 102, 241, 0.08) 0px, transparent 50%), radial-gradient(at 100% 0%, rgba(139, 92, 246, 0.06) 0px, transparent 50%), radial-gradient(at 100% 100%, rgba(79, 70, 229, 0.05) 0px, transparent 50%)"
      }
    }
  },
  plugins: []
};
