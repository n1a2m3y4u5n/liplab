import type { CapacitorConfig } from '@capacitor/cli';

// 개발 확인용: CAP_SERVER_URL=http://localhost:8799/?exhibit=1 로 sync 하면 앱이 그 주소를 연다(출시 빌드에서는 비워 둔다).
const devUrl = process.env.CAP_SERVER_URL;
// 개발 확인용: CAP_ANDROID_SCHEME=http 로 sync 하면 앱 화면 주소가 http://localhost (같은 PC의 http API 를 부를 때)
const scheme = process.env.CAP_ANDROID_SCHEME === 'http' ? 'http' : 'https';

const config: CapacitorConfig = {
  appId: 'kr.liplab.app',
  appName: '립랩',
  webDir: 'dist',
  android: { allowMixedContent: false, adjustMarginsForEdgeToEdge: 'force' },
  server: devUrl ? { androidScheme: scheme, url: devUrl, cleartext: true } : { androidScheme: scheme, cleartext: scheme === 'http' },
  plugins: {
    SplashScreen: { launchAutoHide: true, launchShowDuration: 1200, backgroundColor: '#FFFFFF' },
    StatusBar: { style: 'DARK', backgroundColor: '#FFFFFF', overlaysWebView: false },
  },
};

export default config;
