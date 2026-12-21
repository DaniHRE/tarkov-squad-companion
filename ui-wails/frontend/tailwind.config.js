/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        shell: {
          window: 'var(--shell-window)',
          rail: 'var(--shell-rail)',
          topbar: 'var(--shell-topbar)',
          panel: 'var(--shell-panel)',
          hover: 'var(--shell-hover)',
          border: 'var(--shell-border)',
          text: 'var(--shell-text)',
          muted: 'var(--shell-muted)',
          focus: 'var(--shell-focus)',
        },
        // Tarkov Squad Companion brand colors
        'brand-teal': '#13C6B2',
        'brand-teal-dark': '#09877F',
        'brand-teal-light': '#74E1D0',
        'accent-amber': '#E8A53A',

        // Accent Colors
        'brand-teal': '#13C6B2',
        'warning': '#F2B64A',
        'error': '#ED4245',

        // Dark Theme Background System
        'bg-dark': '#0B1217',
        'bg-darker': '#060A0D',
        'bg-card': '#111A20',
        'bg-hover': '#18242A',

        // Text Colors
        'text-primary': '#FFFFFF',
        'text-secondary': '#B8C7C9',
        'text-muted': '#829397',

        // Border & Accent
        'border-color': '#25343A',
      },
      animation: {
        'pulse-slow': 'pulse 3s cubic-bezier(0.4, 0, 0.6, 1) infinite',
        'gradient-shift': 'gradientShift 3s ease infinite',
        'fade-in-up': 'fadeInUp 0.6s ease forwards',
        'fade-in-left': 'fadeInLeft 1s ease forwards',
        'fade-in-right': 'fadeInRight 1s ease forwards',
        'float': 'float 20s infinite linear',
        'ripple': 'ripple 0.6s linear',
      },
      keyframes: {
        gradientShift: {
          '0%, 100%': { backgroundPosition: '0% 50%' },
          '50%': { backgroundPosition: '100% 50%' },
        },
        fadeInUp: {
          from: { opacity: '0', transform: 'translateY(20px)' },
          to: { opacity: '1', transform: 'translateY(0)' },
        },
        fadeInLeft: {
          from: { opacity: '0', transform: 'translateX(-30px)' },
          to: { opacity: '1', transform: 'translateX(0)' },
        },
        fadeInRight: {
          from: { opacity: '0', transform: 'translateX(30px)' },
          to: { opacity: '1', transform: 'translateX(0)' },
        },
        float: {
          from: { transform: 'translateY(100vh) translateX(0)' },
          to: { transform: 'translateY(-100px) translateX(100px)' },
        },
        ripple: {
          to: { transform: 'scale(4)', opacity: '0' },
        },
      },
      backdropBlur: {
        xs: '2px',
      },
      boxShadow: {
        'glow-sm': '0 0 10px rgba(19, 198, 178, 0.3)',
        'glow-md': '0 0 20px rgba(19, 198, 178, 0.4)',
        'glow-lg': '0 0 30px rgba(19, 198, 178, 0.5)',
        'glow-green': '0 0 20px rgba(0, 212, 170, 0.4)',
      },
    },
  },
  plugins: [
    require('@tailwindcss/forms'),
  ],
}
