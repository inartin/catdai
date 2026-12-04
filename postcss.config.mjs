import { resolve } from "node:path";

const config = {
  plugins: {
    [resolve("src/theme/postcss.cjs")]: {},
    "@tailwindcss/postcss": {},
  },
};

export default config;
