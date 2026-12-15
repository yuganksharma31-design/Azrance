import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        obsidian: "#080808",
        onyx: "#111111",
        charcoal: "#191919",
        gold: {
          DEFAULT: "#C6A66B",
          light: "#DFC48F",
          dark: "#9C7E46",
        },
        ivory: "#F4EFE7",
        muted: "#858585",
      },
      fontFamily: {
        serif: ['"Cormorant Garamond"', "Georgia", "serif"],
        sans: ["Inter", "system-ui", "-apple-system", "sans-serif"],
      },
      letterSpacing: {
        luxury: "0.22em",
        editorial: "0.08em",
      },
    },
  },
  plugins: [],
};

export default config;
