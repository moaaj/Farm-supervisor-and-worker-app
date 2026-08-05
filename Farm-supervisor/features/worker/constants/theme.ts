/**
 * WorkerTrack Theme - CanopyNet green / clean, consistent with the auth screens.
 */

import { Platform } from 'react-native';

// --- CANOPYNET PALETTE ---
const brandGreen = '#2E7D32';      // Primary action (matches login/signup)
const brandGreenDark = '#1B5E20';  // Darker green for gradients/emphasis
const brandGreenLight = '#4CAF50'; // Accent / lighter green
const navy = '#0F1B2D';            // Dark mode background (matches auth)
const navyCard = '#16213E';        // Dark mode card

// Backgrounds (Light Mode)
const lightBg = '#F5F7F5';         // Soft neutral (matches auth screens)
const lightCard = '#FFFFFF';

export const Colors = {
  light: {
    text: '#1B2A20',           // Deep green-charcoal
    textSecondary: brandGreen, // Green subtitles
    textMuted: '#78909C',
    background: lightBg,
    backgroundSecondary: '#E8F5E9', // Light green tint
    card: lightCard,

    // Brand Colors
    tint: brandGreen,
    primary: brandGreen,
    primaryLight: '#C8E6C9',   // Pastel green

    // Feedback Colors
    success: '#2E7D32',
    successLight: '#C8E6C9',
    warning: '#F57C00',
    warningLight: '#FFE0B2',
    error: '#C62828',
    errorLight: '#FFCDD2',
    info: '#0277BD',
    infoLight: '#B3E5FC',

    // UI Elements
    border: '#E0E0E0',
    borderLight: '#ECEFF1',
    icon: '#1B2A20',
    tabIconDefault: '#9FB0A6',
    tabIconSelected: brandGreen,

    // Shadows
    shadow: '#000000',
    overlay: 'rgba(27, 42, 32, 0.55)',
  },
  dark: {
    text: '#FFFFFF',
    textSecondary: brandGreenLight,
    textMuted: '#9FB0C3',
    background: navy,
    backgroundSecondary: '#0B1524',
    card: navyCard,

    // Brand Colors
    tint: brandGreenLight,
    primary: brandGreen,
    primaryLight: '#1B3A24',

    // Feedback Colors
    success: brandGreenLight,
    successLight: '#08360D',
    warning: '#FFB300',
    warningLight: '#423600',
    error: '#FF6B6B',
    errorLight: '#450914',
    info: '#4FC3F7',
    infoLight: '#00363D',

    // UI Elements
    border: '#22405F',
    borderLight: '#2C4A66',
    icon: '#FFFFFF',
    tabIconDefault: '#6B7C90',
    tabIconSelected: brandGreenLight,

    // Shadows
    shadow: '#000000',
    overlay: 'rgba(0, 0, 0, 0.8)',
  },
};

// Convenience brand tokens for gradients / accents used across screens.
export const Brand = {
  green: brandGreen,
  greenDark: brandGreenDark,
  greenLight: brandGreenLight,
  gradient: [brandGreen, brandGreenDark] as const,
};

export const Spacing = {
  xs: 6,   // Increased slightly for more "breathing room"
  sm: 10,
  md: 20,  // Standard gap is now chunky
  lg: 30,
  xl: 40,
  xxl: 60,
};

// ROUNDNESS: High numbers = "Bubbly/Toy" feel
export const BorderRadius = {
  sm: 12,
  md: 20,  // Standard buttons
  lg: 30,  // Cards
  xl: 40,  // Floating Action Buttons
  full: 9999,
};

// FONTS: Added "Rounded" variants to the stack priority
export const Fonts = Platform.select({
  ios: {
    sans: 'system-ui', 
    serif: 'ui-serif',
    rounded: 'Arial Rounded MT Bold', // Built-in iOS rounded font
    mono: 'Menlo',
  },
  default: {
    sans: 'sans-serif',
    serif: 'serif',
    rounded: 'sans-serif-condensed',
    mono: 'monospace',
  },
  web: {
    // Prioritizing rounded fonts for the web
    sans: "'Fredoka', 'Nunito', 'Quicksand', system-ui, sans-serif",
    serif: "'Merriweather', serif",
    rounded: "'Fredoka', 'Nunito', sans-serif",
    mono: "'Fira Code', monospace",
  },
});

export const FontSizes = {
  xs: 12,
  sm: 14,
  md: 16,
  lg: 20, // Larger body text is friendlier
  xl: 24,
  xxl: 30,
  xxxl: 40,
  display: 56, // Massive headers for "Level Up" screens
};

export const FontWeights = {
  normal: '400' as const,
  medium: '500' as const,
  semibold: '700' as const, // Bumped up: Games use bold text often
  bold: '800' as const,
  extrabold: '900' as const,
};