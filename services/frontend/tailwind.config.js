/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#1d1d1f",
        canvas: "#f5f5f7",
        accent: { DEFAULT: "#0071e3", strong: "#0066cc" },
        // Legacy names from the old lime palette. Kept so existing pages
        // (bg-lime, glass-lime, ring-lime ...) adopt the CodeOrigin blue
        // accent without touching every call site; values are blue tints.
        lime: "#bcd9fb",
        limedark: "#8dbdf5",
        // ChangeGuard's page palette, so its pages render unchanged inside this app.
        surface: "#ffffff",
        surface2: "#f2f2f4",
        border: "#e3e3e8",
        muted: "#55555b",
        accentdark: "#0066cc",
        low: "#1a9d4b",
        medium: "#b7791f",
        high: "#e8590c",
        critical: "#d92d4a",
      },
      borderRadius: {
        "2xl": "1rem",
        "3xl": "1.5rem",
      },
    },
  },
  plugins: [],
};
