import type { CapacitorConfig } from '@capacitor/cli';

// Native shells wrap the built web app (dist/). Store builds come later (decision 0004: PWA → Android → iOS).
// No server.url here: production native builds load bundled assets, and talk to the API through VITE_API_BASE.
const config: CapacitorConfig = {
  appId: 'kr.liplab.app',
  appName: 'LIPLAB',
  webDir: 'dist',
  backgroundColor: '#f6f3ec',
  android: {
    allowMixedContent: false,
  },
  ios: {
    contentInset: 'never',
    // keep WKWebView from pausing audio on route changes as little as possible; audio session handling lives in a plugin later
    limitsNavigationsToAppBoundDomains: true,
  },
  plugins: {
    Haptics: {},
  },
};

export default config;
