// RazorX2 Proprietary. ©2026 RazorX2. Use and disclosure are subject to the RazorX2 Master Software
// License Agreement, with all rights reserved except as expressly granted therein. See LICENSE.

import { definePreset } from '@primeuix/themes';
import Aura from '@primeuix/themes/aura';

// BeaconAI's brand ramps (plugin-sdk-front ThemeService). The slot a color sits in matters more
// than its name: light uses content.background={0}, border={200}, muted={500}, text={700}.
const LIGHT_SURFACE = {
  0: '#ffffff',
  50: '#f5f8f8',
  100: '#eaf0f0',
  200: '#dce6e6',
  300: '#c2d1d1',
  400: '#8fa6a7',
  500: '#547072',
  600: '#45595b',
  700: '#2e3f40',
  800: '#1c2829',
  900: '#0f1819',
  950: '#0a1011',
};

// Dark uses content.background={900}, border={700}, muted={400}, text={0}.
const DARK_SURFACE = {
  0: '#ffffff',
  50: '#e9f4f2',
  100: '#d2e2e2',
  200: '#b0c4c4',
  300: '#98afb0',
  400: '#8da4a5',
  500: '#6c8788',
  600: '#4f6668',
  700: '#2a4347',
  800: '#15262a',
  900: '#0c191d',
  950: '#06100f',
};

// The palette PrimeNG derives from the brand seed #36927a, written out so no runtime call is needed.
const PRIMARY = {
  50: '#f5faf8',
  100: '#cfe5df',
  200: '#a9d0c6',
  300: '#82bbad',
  400: '#5ca793',
  500: '#36927a',
  600: '#2e7c68',
  700: '#266655',
  800: '#1e5043',
  900: '#163a31',
  950: '#0e251f',
};

export const BrandPreset = definePreset(Aura, {
  semantic: {
    primary: PRIMARY,
    colorScheme: {
      light: { surface: LIGHT_SURFACE },
      dark: { surface: DARK_SURFACE },
    },
  },
});
