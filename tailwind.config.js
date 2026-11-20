/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        display: ['Outfit', 'Inter', 'sans-serif'],
      },
      colors: {
        // SMARTLIFE brand palette
        void: {
          950: '#03030a',
          900: '#07071a',
          800: '#0d0d2b',
          700: '#12123d',
        },
        cosmos: {
          500: '#7c3aed',
          400: '#8b5cf6',
          300: '#a78bfa',
          200: '#c4b5fd',
          100: '#ede9fe',
        },
        aurora: {
          500: '#06b6d4',
          400: '#22d3ee',
          300: '#67e8f9',
        },
        nebula: {
          500: '#ec4899',
          400: '#f472b6',
          300: '#f9a8d4',
        },
        surface: {
          900: '#0f0f1f',
          800: '#141428',
          700: '#1a1a35',
          600: '#202042',
          500: '#2a2a5a',
        },
      },
      backgroundImage: {
        'cosmos-gradient': 'linear-gradient(135deg, #7c3aed 0%, #06b6d4 100%)',
        'nebula-gradient': 'linear-gradient(135deg, #ec4899 0%, #7c3aed 100%)',
        'void-gradient': 'linear-gradient(180deg, #07071a 0%, #03030a 100%)',
        'glass-gradient': 'linear-gradient(135deg, rgba(255,255,255,0.05) 0%, rgba(255,255,255,0.02) 100%)',
      },
      animation: {
        'pulse-slow': 'pulse 3s cubic-bezier(0.4, 0, 0.6, 1) infinite',
        'float': 'float 6s ease-in-out infinite',
        'shimmer': 'shimmer 2s linear infinite',
        'glow': 'glow 2s ease-in-out infinite alternate',
        'fadeIn': 'fadeIn 0.3s ease-out',
        'slideUp': 'slideUp 0.4s ease-out',
        'slideRight': 'slideRight 0.3s ease-out',
        'typing': 'typing 1.2s steps(3) infinite',
      },
      keyframes: {
        float: {
          '0%, 100%': { transform: 'translateY(0px)' },
          '50%': { transform: 'translateY(-10px)' },
        },
        shimmer: {
          '0%': { backgroundPosition: '-200% 0' },
          '100%': { backgroundPosition: '200% 0' },
        },
        glow: {
          '0%': { boxShadow: '0 0 20px rgba(124, 58, 237, 0.3)' },
          '100%': { boxShadow: '0 0 40px rgba(124, 58, 237, 0.6)' },
        },
        fadeIn: {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        slideUp: {
          '0%': { opacity: '0', transform: 'translateY(12px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        slideRight: {
          '0%': { opacity: '0', transform: 'translateX(-12px)' },
          '100%': { opacity: '1', transform: 'translateX(0)' },
        },
        typing: {
          '0%': { content: "''" },
          '33%': { content: "'.'" },
          '66%': { content: "'..'" },
          '100%': { content: "'...'" },
        },
      },
      boxShadow: {
        'cosmos': '0 0 30px rgba(124, 58, 237, 0.25)',
        'aurora': '0 0 30px rgba(6, 182, 212, 0.25)',
        'glow-sm': '0 0 10px rgba(124, 58, 237, 0.4)',
        'glow-md': '0 0 20px rgba(124, 58, 237, 0.4)',
        'glass': '0 8px 32px rgba(0, 0, 0, 0.4)',
        'inner-glass': 'inset 0 1px 0 rgba(255,255,255,0.08)',
      },
      backdropBlur: {
        xs: '2px',
      },
    },
  },
  plugins: [],
}
