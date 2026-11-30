/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      colors: {
        // Apple-glass light palette (shared with services/frontend/ProcureFlow).
        ink: "#111214",
        canvas: "#F3F4F1",
        lime: "#D9F26A",
        limedark: "#C7E14F",
        // Back-compat semantic aliases so existing bg-surface/text-muted/etc.
        // classNames across every page keep working, just remapped to the
        // light glass values instead of the old dark theme.
        base: "#F3F4F1",
        surface: "#FFFFFF",
        surface2: "#F5F5F3",
        border: "#E4E4DE",
        muted: "#6B7280",
        accent: "#D9F26A",
        accentdark: "#C7E14F",
        low: "#3FB950",
        medium: "#D29922",
        high: "#F0883E",
        critical: "#F85149",
      },
      borderRadius: {
        xl: "0.75rem",
        "2xl": "1rem",
        "3xl": "1.5rem",
      },
      fontFamily: {
        mono: ["ui-monospace", "SFMono-Regular", "Menlo", "monospace"],
      },
    },
  },
  plugins: [],
};
