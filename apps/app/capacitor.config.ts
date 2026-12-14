import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'kr.liplab.app',
  appName: '립랩',
  webDir: 'dist',
  android: { allowMixedContent: false },
  server: { androidScheme: 'https' },
  plugins: {
    SplashScreen: { launchAutoHide: false, backgroundColor: '#FFFFFF' },
    StatusBar: { style: 'LIGHT', backgroundColor: '#FFFFFF', overlaysWebView: false },
  },
};

export default config;
