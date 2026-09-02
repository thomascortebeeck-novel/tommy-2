import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.kidsnovel.app',
  appName: 'KidsNovel',
  webDir: 'dist',
  server: {
    allowNavigation: ['kidsnovel.com'],
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 2000,
      backgroundColor: '#fbf2a6',
      showSpinner: false,
      launchAutoHide: true,
    },
    Keyboard: {
      resize: 'body',
      scrollPadding: false,
    },
    StatusBar: {
      style: 'LIGHT',
      backgroundColor: '#fbf2a6',
    },
  },
};

export default config;
