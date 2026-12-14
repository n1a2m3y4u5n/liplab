// 실제 서비스 모드로 열렸는데 기기에 전시 모드가 넣은 시안 기록이 남아 있으면 지운다(작업 REAL).
// 다른 모듈이 저장소를 읽기 전에 돌아야 해서 app.js 의 두 번째 import 로 둔다.
import { isExhibit, isLoginPreview, purgeSeededRecords } from './exhibit.js';

if (!isExhibit() && !isLoginPreview()) purgeSeededRecords();
