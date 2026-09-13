/** @type {import('tailwindcss').Config} */
module.exports = {
  presets: [require("@novel/config/tailwind-preset")],
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
};
