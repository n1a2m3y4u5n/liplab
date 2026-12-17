# 화면 ↔ 기기 연결점 (APP 탭이 Capacitor 쪽을 붙일 곳)

화면 코드(`apps/app/web`)는 Capacitor를 직접 부르지 않는다. 기기 쪽(`native/`)이 아래 이름으로 연결한다.
모두 없어도 웹에서 그대로 돈다.

## 기기 → 화면 (기기 쪽이 만들어 두는 것)

| 이름 | 모양 | 화면이 쓰는 곳 |
|---|---|---|
| `window.LIPLAB_NATIVE` | 객체. 있으면 "앱 안에서 도는 중"으로 본다 | `back-key.js` |
| `window.LIPLAB_NATIVE.onBack(fn)` | 하드웨어 뒤로 단추가 눌릴 때 `fn()`을 부르도록 등록. `fn`은 처리했으면 `true`, 앱을 닫아야 하면 `false` | `back-key.js` `installBackKey()` |
| `window.LIPLAB_NATIVE.exitApp()` | 앱을 닫는다(Capacitor `App.exitApp()`) | 탭 첫 화면에서 2초 안에 뒤로 두 번 |
| `liplab:native-ready` 이벤트 | `window`에 보낸다. `LIPLAB_NATIVE`를 화면보다 늦게 만들면 이때 `onBack`을 다시 찾는다 | `back-key.js` |

예(기기 쪽):

```js
import { App } from '@capacitor/app';
let backFn = null;
window.LIPLAB_NATIVE = {
  onBack(fn) { backFn = fn; },
  exitApp() { App.exitApp(); },
};
App.addListener('backButton', () => { if (!backFn || backFn() === false) App.exitApp(); });
window.dispatchEvent(new Event('liplab:native-ready'));
```

## 화면 → 기기 (화면이 열어 두는 것)

| 이름 | 하는 일 |
|---|---|
| `window.liplabHandleBack()` | 뒤로 한 번 처리. `onBack`을 못 쓰는 경우 기기 쪽이 직접 불러도 된다. 반환값은 위와 같다 |
| `window.liplabBack()` | 화면 안 뒤로(세부 → 목록 → 탭 첫 화면)만 한다. 창·확인은 묻지 않는다 |

## 뒤로 규칙 (`back-key.js`)

1. 떠 있는 창(물어보는 창, 아래에서 올라오는 창, 사용법 안내)이 있으면 그 창만 닫는다.
2. 연습·놀이 중(집중 화면의 X 가 있고 한 문제라도 했을 때. quit-state.js, 왼쪽 위 X 와 같은 규칙)이면 "그만할까요?"를 묻는다. 시작 전·끝 화면은 묻지 않고 바로 나간다.
3. 탭 첫 화면(오늘·연습·놀이·카드·기록)이면 "한 번 더 누르면 앱을 닫아요" 안내, 2초 안에 다시 누르면 `exitApp()`.
4. 그 밖에는 실제로 온 화면으로 돌아간다(`nav-back.js`의 `backTarget`).

웹(브라우저 뒤로)도 `popstate`로 같은 규칙을 쓴다. `window.LIPLAB_NATIVE`가 있으면 `popstate`는 건드리지 않는다.

## 그 밖에 화면이 이미 하는 것

- 안전 영역: `nd.css`의 `--n-safe-b`·`--n-safe-l`·`--n-safe-r`, 위는 `--n-top`(`env(safe-area-inset-*)`). `index.html`에 `viewport-fit=cover`.
- 키보드: `device.js`가 키보드가 떠 있으면 `<html class="is-kb">`(아래 탭 막대 숨김)·가려진 입력칸을 보이는 곳으로 올림. 기기 쪽 Keyboard 플러그인은 `resize: 'native'`(또는 기본값)로 두면 된다.
- 오프라인: 못 올린 연습 기록은 `localStorage['liplab.outbox']`에 모았다가 `online` 이벤트 때 올린다(`learn-store.js` `flushOutbox`). 기기 쪽 Network 플러그인이 연결 상태를 알면 `window.dispatchEvent(new Event('online'))`을 보내 주면 된다.

## 안드로이드 앱에서 실제로 잇는 곳
- `native/native.js` 의 `installBackButton()` 이 Capacitor `App.addListener('backButton')` 을 `LIPLAB_NATIVE.onBack` 으로 잇고, `exitApp()` 은 `App.exitApp()` 을 부른다. `native/boot.js` 가 앱 안에서만 화면보다 먼저 부른다.
- 기기 글자 배율을 정확히 아는 쪽은 `document.documentElement.dataset.bigText = '150' | '200'` 과 `dataset.bigTextFixed = '1'` 을 함께 넣으면 device.js 의 어림 재기를 건너뛴다.
