/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        // Wolf Lubricants brand tokens (sourced from be.wolflubes.com basic.css)
        'wolf-primary': '#043559',     // hero / chrome
        'wolf-primary-sat': '#496E90', // saturated mid-blue (gradient stop)
        'wolf-secondary': '#1DA5DB',   // bright blue
        'wolf-cyan': '#00B7FF',        // primary accent — CTAs, focus, highlights
        'wolf-teal': '#01E0D2',        // accent — success / "correct" markers
        'wolf-error': '#E74C3C',       // error red — "wrong" markers only
        'wolf-bg-light': '#F1F5F6',    // light surface (unused in dark UI but available)
        'wolf-text': '#12120D',        // body text on light
        'wolf-dark': '#021F36',        // deeper navy for cards
      },
      fontFamily: {
        sans: ['"Titillium Web"', 'Inter', 'system-ui', '-apple-system', 'sans-serif'],
        display: ['"Titillium Web"', 'Impact', 'sans-serif'],
      },
    },
  },
  plugins: [],
}
