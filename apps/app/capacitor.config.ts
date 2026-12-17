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
    // 화면 묶음 실시간 업데이트(OTA): 수동 모드. 플러그인의 자동 확인·통계·채널은 모두 끈다(외부 서비스에 아무것도 보내지 않는다).
    // 확인·받기는 앱 코드(web/native/ota.js)가 우리 서버(liplab.app/app-update)와만 한다. 켠 묶음이 10~20초 안에 '준비됨'을 못 보내면 이전 묶음으로 자동 복귀.
    CapacitorUpdater: { autoUpdate: false, statsUrl: '', channelUrl: '', updateUrl: '', appReadyTimeout: 20000, resetWhenUpdate: true, autoDeleteFailed: true, autoDeletePrevious: true },
    // 연습 알림(web/notify.js): 상태 표시줄 작은 아이콘(res/drawable/ic_stat_liplab.xml, 흰 파도)과 색
    LocalNotifications: { smallIcon: 'ic_stat_liplab', iconColor: '#155DFC' },
    SplashScreen: { launchAutoHide: false, launchShowDuration: 0, backgroundColor: '#FFFFFF' },
    StatusBar: { style: 'LIGHT', // LIGHT = 밝은 바탕용(어두운 글자). DARK 는 어두운 바탕용이라 흰 바탕에서 시계가 안 보임
       backgroundColor: '#FFFFFF', overlaysWebView: false },
  },
};

export default config;
