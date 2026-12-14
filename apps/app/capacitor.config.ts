import type { CapacitorConfig } from '@capacitor/cli';

// 개발 확인용: CAP_SERVER_URL=http://localhost:8799/?exhibit=1 로 sync 하면 앱이 그 주소를 연다(출시 빌드에서는 비워 둔다).
const devUrl = process.env.CAP_SERVER_URL;

const config: CapacitorConfig = {
  appId: 'kr.liplab.app',
  appName: '립랩',
  webDir: 'dist',
  android: { allowMixedContent: false },
  server: devUrl ? { androidScheme: 'https', url: devUrl, cleartext: true } : { androidScheme: 'https' },
  plugins: {
    SplashScreen: { launchAutoHide: true, launchShowDuration: 1200, backgroundColor: '#FFFFFF' },
    StatusBar: { style: 'LIGHT', backgroundColor: '#FFFFFF', overlaysWebView: false },
  },
};

export default config;
