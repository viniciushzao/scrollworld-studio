import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: ["class"],
  content: [
    "./src/**/*.{js,ts,jsx,tsx,mdx}",
    "./public/**/*.html",
  ],
  theme: {
    container: {
      center: true,
      padding: "2rem",
      screens: {
        "2xl": "1400px",
      },
    },
    extend: {
      colors: {
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        primary: {
          DEFAULT: "hsl(var(--primary))",
          foreground: "hsl(var(--primary-foreground))",
        },
        secondary: {
          DEFAULT: "hsl(var(--secondary))",
          foreground: "hsl(var(--secondary-foreground))",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive))",
          foreground: "hsl(var(--destructive-foreground))",
        },
        muted: {
          DEFAULT: "hsl(var(--muted))",
          foreground: "hsl(var(--muted-foreground))",
        },
        accent: {
          DEFAULT: "hsl(var(--accent))",
          foreground: "hsl(var(--accent-foreground))",
        },
        popover: {
          DEFAULT: "hsl(var(--popover))",
          foreground: "hsl(var(--popover-foreground))",
        },
        card: {
          DEFAULT: "hsl(var(--card))",
          foreground: "hsl(var(--card-foreground))",
        },
        // Apple Human Interface Guidelines (HIG) Palette & Materials
        apple: {
          bg: "#000000",
          surface: "#0c0c0e",
          secondaryBg: "#161618",
          tertiaryBg: "#1c1c1e",
          elevated: "#242426",
          card: "rgba(28, 28, 30, 0.65)",
          glass: "rgba(22, 22, 24, 0.75)",
          blue: "#0071e3",
          blueHover: "#0077ED",
          indigo: "#5e5ce6",
          purple: "#af52de",
          pink: "#ff2d55",
          teal: "#64d2ff",
          green: "#30d158",
          orange: "#ff9f0a",
          red: "#ff453a",
          gray: "#8e8e93",
          gray2: "#636366",
          gray3: "#48484a",
          gray4: "#3a3a3c",
          gray5: "#2c2c2e",
          gray6: "#1c1c1e",
          label: "#f5f5f7",
          secondaryLabel: "#86868b",
          tertiaryLabel: "#6e6e73",
          quaternaryLabel: "#48484a",
          border: "rgba(255, 255, 255, 0.1)",
          borderSubtle: "rgba(255, 255, 255, 0.06)",
          borderFocus: "rgba(0, 113, 227, 0.6)",
        },
        // OrbitFlow Brand Palette
        orbit: {
          blue: "#2997ff",
          cyan: "#00f3ff",
          cyanAccessible: "#0077b6",
          titanium: "#e2e2e8",
          black: "#000000",
          surface: "#181c24",
        },
        // Cyber & Spatial Palette Aliases
        cyber: {
          black: "#000000",
          surface: "#0c0c0e",
          elevated: "#181c24",
          card: "rgba(24, 28, 36, 0.72)",
          panel: "rgba(18, 18, 20, 0.82)",
          neonCyan: "#00f3ff",
          neonPurple: "#2997ff",
          neonPink: "#00f3ff",
          neonGreen: "#30d158",
          electricBlue: "#2997ff",
        },
        spatial: {
          dark: "#000000",
          depth: "#08080a",
          deep: "#181c24",
          border: "rgba(226, 226, 232, 0.12)",
          borderHover: "rgba(0, 243, 255, 0.5)",
          glow: "rgba(0, 243, 255, 0.25)",
          accent: "#00f3ff",
          violet: "#2997ff",
        },
        hud: {
          active: "#30d158",
          warning: "#ff9f0a",
          danger: "#ff453a",
          cyan: "#00f3ff",
          muted: "#86868b",
        },
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
        xl: "1rem",
        "2xl": "1.25rem",
        "3xl": "1.75rem",
        "4xl": "2.25rem",
        "squircle": "24px",
      },
      fontFamily: {
        sans: [
          "var(--font-jakarta)",
          '"Plus Jakarta Sans"',
          "var(--font-inter)",
          "Inter",
          "-apple-system",
          "BlinkMacSystemFont",
          "sans-serif",
        ],
        display: [
          "var(--font-jakarta)",
          '"Plus Jakarta Sans"',
          "var(--font-inter)",
          "sans-serif",
        ],
        mono: [
          '"SF Mono"',
          "ui-monospace",
          "SFMono-Regular",
          "Menlo",
          "Monaco",
          "Consolas",
          "monospace",
        ],
      },
      boxShadow: {
        "apple-card": "0 0 0 1px rgba(255, 255, 255, 0.08), 0 12px 32px rgba(0, 0, 0, 0.5)",
        "apple-elevated": "0 0 0 1px rgba(255, 255, 255, 0.12), 0 20px 48px rgba(0, 0, 0, 0.7)",
        "apple-modal": "0 0 0 1px rgba(255, 255, 255, 0.15), 0 24px 64px rgba(0, 0, 0, 0.8)",
        "apple-button": "0 1px 2px rgba(0, 0, 0, 0.2), inset 0 1px 0 rgba(255, 255, 255, 0.15)",
        "glow-cyan": "0 0 30px rgba(0, 243, 255, 0.35)",
        "glow-cyan-lg": "0 0 50px rgba(41, 151, 255, 0.45)",
        "glow-purple": "0 0 30px rgba(41, 151, 255, 0.35)",
        "glow-emerald": "0 0 25px rgba(48, 209, 88, 0.35)",
        "glass-panel": "0 20px 40px rgba(0, 0, 0, 0.6), inset 0 1px 0 rgba(255, 255, 255, 0.1)",
        "spatial-depth": "0 25px 50px -12px rgba(0, 0, 0, 0.8), 0 0 50px rgba(0, 243, 255, 0.22)",
      },
      backgroundImage: {
        "spatial-radial": "radial-gradient(ellipse at top, rgba(0, 243, 255, 0.14), transparent 70%), radial-gradient(ellipse at bottom, rgba(41, 151, 255, 0.12), transparent 70%)",
        "cyber-grid": "linear-gradient(to right, rgba(255, 255, 255, 0.05) 1px, transparent 1px), linear-gradient(to bottom, rgba(255, 255, 255, 0.05) 1px, transparent 1px)",
        "neon-glow": "linear-gradient(135deg, rgba(0, 243, 255, 0.45), rgba(41, 151, 255, 0.32), rgba(226, 226, 232, 0.18))",
        "fluid-gradient": "linear-gradient(135deg, #00f3ff, #2997ff, #e2e2e8)",
      },
      keyframes: {
        "accordion-down": {
          from: { height: "0" },
          to: { height: "var(--radix-accordion-content-height)" },
        },
        "accordion-up": {
          from: { height: "var(--radix-accordion-content-height)" },
          to: { height: "0" },
        },
        shimmer: {
          "100%": {
            transform: "translateX(100%)",
          },
        },
        "spatial-float": {
          "0%, 100%": {
            transform: "translateY(0px) rotate(0deg)",
          },
          "50%": {
            transform: "translateY(-6px) rotate(0.5deg)",
          },
        },
        "hud-pulse": {
          "0%, 100%": {
            transform: "scale(1)",
            opacity: "1",
          },
          "50%": {
            transform: "scale(1.25)",
            opacity: "0.65",
          },
        },
        "pulse-glow": {
          "0%, 100%": {
            opacity: "1",
            boxShadow: "0 0 20px rgba(6, 182, 212, 0.6)",
          },
          "50%": {
            opacity: "0.5",
            boxShadow: "0 0 8px rgba(6, 182, 212, 0.2)",
          },
        },
        "scene-dive": {
          "0%": {
            transform: "scale(1) translateZ(0)",
            opacity: "1",
          },
          "100%": {
            transform: "scale(1.08) translateZ(40px)",
            opacity: "0",
          },
        },
        "radar-scan": {
          "0%": {
            transform: "rotate(0deg)",
          },
          "100%": {
            transform: "rotate(360deg)",
          },
        },
        "gradient-fluid": {
          "0%, 100%": {
            backgroundPosition: "0% 50%",
          },
          "50%": {
            backgroundPosition: "100% 50%",
          },
        },
        "spin-slow": {
          from: {
            transform: "rotate(0deg)",
          },
          to: {
            transform: "rotate(360deg)",
          },
        },
      },
      animation: {
        "accordion-down": "accordion-down 0.2s ease-out",
        "accordion-up": "accordion-up 0.2s ease-out",
        shimmer: "shimmer 2s infinite linear",
        "spatial-float": "spatial-float 6s ease-in-out infinite",
        "hud-pulse": "hud-pulse 2s cubic-bezier(0.4, 0, 0.6, 1) infinite",
        "pulse-glow": "pulse-glow 2.5s ease-in-out infinite",
        "scene-dive": "scene-dive 0.8s cubic-bezier(0.16, 1, 0.3, 1) forwards",
        "radar-scan": "radar-scan 4s linear infinite",
        "gradient-fluid": "gradient-fluid 8s ease infinite",
        "spin-slow": "spin-slow 12s linear infinite",
      },
    },
  },
  plugins: [],
};

export default config;
