// 새 디자인 · 대화와 이야기가 같이 쓰는 것 (상황 대화 · 내 상황 · 이야기)
// - 그림: 이야기 표지 6개, 장면 4개, 인물 6명은 피그마에서 그대로 옮겼다(색만 --n-* 이름으로).
//   나머지 인물은 같은 머리·어깨 틀에 머리 모양, 모자, 옷깃을 바꿔 그린다. 장면 그림이 없으면 표지를 크게 쓴다.
// - 소리 물결: 들려준 곳은 파랑(--n-blue), 나머지는 --n-line-input.
// - 화면 틀: 위쪽 줄(nkTop) + 상대 칸(.nk-them) + 내 칸(.nk-me). 모양은 nd-talk.css 의 nk- 이름.
import { esc, at, nIcon, nButton, nQuit, nProgress, openPanel } from '../nd.js';
import { listenSpeed } from '../nd-listen.js';
import { say, stop as stopTts, getKnownDuration } from '../tts-play.js';
import { reducedMotion } from '../motion.js';

/* ───────── 그림 ───────── */
const COVERS = {
  1: '<path d="M142 146C176.242 146 204 118.242 204 84C204 49.7583 176.242 22 142 22C107.758 22 80 49.7583 80 84C80 118.242 107.758 146 142 146Z" fill="var(--n-screen)"/><path d="M140.07 90.7289C149.095 93.3168 159.497 84.6554 163.303 71.3832C167.108 58.1109 162.877 45.2537 153.852 42.6658C144.827 40.0779 134.426 48.7393 130.62 62.0115C126.814 75.2838 131.045 88.141 140.07 90.7289Z" fill="var(--n-blue)"/><path d="M129.052 121.899C135.423 123.726 142.192 119.612 144.171 112.71C146.15 105.809 142.589 98.733 136.219 96.9063C129.848 95.0795 123.079 99.1935 121.1 106.095C119.121 112.997 122.681 120.072 129.052 121.899Z" fill="var(--n-blue)"/><path d="M204 84C204 118.242 176.242 146 142 146C107.758 146 80 118.242 80 84C80 49.7583 107.758 22 142 22C176.242 22 204 49.7583 204 84Z" stroke-width="14" stroke="var(--n-ink)"/><path d="M192 134L236 178" stroke-width="24" stroke-linecap="round" stroke="var(--n-ink)"/>',
  2: '<path d="M226 96C244.778 96 260 80.7777 260 62C260 43.2223 244.778 28 226 28C207.222 28 192 43.2223 192 62C192 80.7777 207.222 96 226 96Z" fill="var(--n-blue-soft)"/><path d="M60 14C120 2.00003 200 4.00003 262 18" stroke-width="10" stroke-linecap="round" stroke="var(--n-ink)"/><path d="M122 12L132 152M196 10L186 152" stroke-width="5" stroke-linecap="round" stroke="var(--n-ink)"/><path d="M140 104C128 124 116 148 112 176C140 188 178 188 206 176C202 148 190 124 178 104H140Z" fill="var(--n-blue)"/><path d="M140 78C134 88 134 98 138 110H180C184 98 184 88 178 78C168 72 150 72 140 78Z" fill="var(--n-screen)"/><path d="M141 84L129 92M177 84L190 92" stroke-width="13" stroke-linecap="round" stroke="var(--n-screen)"/><path d="M159 73C170.598 73 180 63.598 180 52C180 40.402 170.598 31 159 31C147.402 31 138 40.402 138 52C138 63.598 147.402 73 159 73Z" fill="var(--n-blue-soft)"/><path d="M138 54C136 34 146 26 160 26C174 26 183 36 180 54C174 46 168 42 159 40C150 42 143 46 138 54Z" fill="var(--n-ink)"/><path d="M178 46C188 58 188 76 182 92" stroke-width="8" stroke-linecap="round" stroke="var(--n-ink)"/><path d="M116 156H202" stroke-width="9" stroke-linecap="round" stroke="var(--n-ink)"/>',
  3: '<path d="M136 176C92 176 58 152 58 116C58 79.9998 92 57.9998 128 59.9998L118 85.9998L134 110L120 136L136 176Z" fill="var(--n-blue-soft)"/><path d="M184 176C228 176 262 152 262 116C262 79.9998 228 57.9998 192 59.9998L202 85.9998L186 110L200 136L184 176Z" fill="var(--n-blue-soft)"/><path d="M128 60L118 86L134 110L120 136L136 176" stroke-width="8" stroke-linecap="round" stroke-linejoin="round" stroke="var(--n-ink)"/><path d="M192 60L202 86L186 110L200 136L184 176" stroke-width="8" stroke-linecap="round" stroke-linejoin="round" stroke="var(--n-ink)"/><path d="M160 101C169.389 101 177 93.3888 177 84C177 74.6112 169.389 67 160 67C150.611 67 143 74.6112 143 84C143 93.3888 150.611 101 160 101Z" fill="var(--n-blue)"/><path d="M166 78H154V90H166V78Z" fill="var(--n-screen)"/><path d="M160 151C169.389 151 177 143.389 177 134C177 124.611 169.389 117 160 117C150.611 117 143 124.611 143 134C143 143.389 150.611 151 160 151Z" fill="var(--n-blue)"/><path d="M166 128H154V140H166V128Z" fill="var(--n-screen)"/><path d="M160 53C169.389 53 177 45.3888 177 36C177 26.6112 169.389 19 160 19C150.611 19 143 26.6112 143 36C143 45.3888 150.611 53 160 53Z" fill="var(--n-blue)"/><path d="M166 30H154V42H166V30Z" fill="var(--n-screen)"/><path d="M212 34.0001C224 22.0001 238 22.0001 246 32.0001C256 22.0001 270 18.0001 284 22.0001C272 28.0001 262 36.0001 254 46.0001L266 62.0001L248 52.0001L234 66.0001L238 46.0001C230 40.0001 222 36.0001 212 34.0001Z" fill="var(--n-ink)"/>',
  4: '<path d="M44 150C44 136 60 130 72 138C78 124 102 124 106 140C118 138 124 150 116 158H52C46 158 44 154 44 150Z" fill="var(--n-screen)"/><path d="M214 65.9998C214 53.9998 228 47.9998 238 55.9998C244 43.9998 264 43.9998 268 57.9998C280 55.9998 286 67.9998 278 75.9998H222C216 75.9998 214 71.9998 214 65.9998Z" fill="var(--n-screen)"/><path d="M160 8C120 8 96 36 96 68C96 98 124 118 140 140H180C196 118 224 98 224 68C224 36 200 8 160 8Z" fill="var(--n-ink)"/><path d="M160 8C142 24 134 44 134 68C134 98 146 120 152 140H168C174 120 186 98 186 68C186 44 178 24 160 8Z" fill="var(--n-blue)"/><path d="M143 140L147 166M177 140L173 166" stroke-width="4" stroke="var(--n-ink)"/><path d="M173 162H147C143.686 162 141 164.686 141 168V184C141 187.314 143.686 190 147 190H173C176.314 190 179 187.314 179 184V168C179 164.686 176.314 162 173 162Z" fill="var(--n-ink)"/>',
  5: '<path d="M152 18V132" stroke-width="9" stroke-linecap="round" stroke="var(--n-ink)"/><path d="M164 26C200 46 226 80 232 118H164V26Z" fill="var(--n-screen)"/><path d="M140 50C118 66 100 92 94 118H140V50Z" fill="var(--n-blue-soft)"/><path d="M242 130H78C71.3726 130 66 135.373 66 142C66 148.627 71.3726 154 78 154H242C248.627 154 254 148.627 254 142C254 135.373 248.627 130 242 130Z" fill="var(--n-ink)"/><path d="M30 172C46 158 62 158 78 172C94 186 110 186 126 172C142 158 158 158 174 172C190 186 206 186 222 172C238 158 254 158 270 172C278 179 284 182 292 182" stroke-width="10" stroke-linecap="round" stroke="var(--n-blue)"/>',
  6: '<path d="M222 12H204C199.582 12 196 15.5817 196 20V176C196 180.418 199.582 184 204 184H222C226.418 184 230 180.418 230 176V20C230 15.5817 226.418 12 222 12Z" fill="var(--n-ink)"/><path d="M196 40H212M196 68H218M196 96H212M196 124H218M196 152H212" stroke-width="5" stroke="var(--n-screen)"/><path d="M88 184C88 138 100 122 126 122C152 122 164 138 164 184H88Z" fill="var(--n-blue)"/><path d="M126 118C141.464 118 154 105.464 154 90C154 74.536 141.464 62 126 62C110.536 62 98 74.536 98 90C98 105.464 110.536 118 126 118Z" fill="var(--n-blue-soft)"/><path d="M97.0004 92C94.0004 64 108 52 127 52C146 52 158 66 155 92C146 84 140 78 137 72C124 80 108 82 97.0004 92Z" fill="var(--n-ink)"/><path d="M112 46H184" stroke-width="7" stroke-linecap="round" stroke="var(--n-ink)"/><path d="M60 184H246" stroke-width="8" stroke-linecap="round" stroke="var(--n-ink)"/>',
};
const SCENES = {
  's1-art-01': '<path d="M170 280C230.751 280 280 230.751 280 170C280 109.249 230.751 60 170 60C109.249 60 60 109.249 60 170C60 230.751 109.249 280 170 280Z" fill="var(--n-screen)"/><path d="M840 30H300V540H840V30Z" fill="var(--n-blue-soft)"/><path d="M453 110H337V286H453V110Z" fill="var(--n-screen)"/><path d="M445 118H345V278H445V118Z" fill="var(--n-ink)"/><path d="M399 118H391V278H399V118Z" fill="var(--n-screen)"/><path d="M445 194H345V202H445V194Z" fill="var(--n-screen)"/><path d="M803 110H687V286H803V110Z" fill="var(--n-screen)"/><path d="M795 118H695V278H795V118Z" fill="var(--n-ink)"/><path d="M749 118H741V278H749V118Z" fill="var(--n-screen)"/><path d="M795 194H695V202H795V194Z" fill="var(--n-screen)"/><path d="M654 170H486V540H654V170Z" fill="var(--n-screen)"/><path d="M500 250C500 160 640 160 640 250H500Z" fill="var(--n-ink)"/><path d="M640 262H500V540H640V262Z" fill="var(--n-blue)"/><path d="M618 409C622.971 409 627 404.971 627 400C627 395.029 622.971 391 618 391C613.029 391 609 395.029 609 400C609 404.971 613.029 409 618 409Z" fill="var(--n-screen)"/><path d="M612 290H528V370H612V290Z" fill="var(--n-blue-soft)"/><path d="M670 500H470V540H670V500Z" fill="var(--n-line)"/><path d="M840 30H300V56H840V30Z" fill="var(--n-line-input)"/><path d="M330 430V540" stroke-width="8" stroke-linecap="round" stroke-linejoin="round" stroke="var(--n-ink)"/><path d="M370 430V540" stroke-width="8" stroke-linecap="round" stroke-linejoin="round" stroke="var(--n-ink)"/><path d="M410 430V540" stroke-width="8" stroke-linecap="round" stroke-linejoin="round" stroke="var(--n-ink)"/><path d="M450 430V540" stroke-width="8" stroke-linecap="round" stroke-linejoin="round" stroke="var(--n-ink)"/><path d="M690 430V540" stroke-width="8" stroke-linecap="round" stroke-linejoin="round" stroke="var(--n-ink)"/><path d="M730 430V540" stroke-width="8" stroke-linecap="round" stroke-linejoin="round" stroke="var(--n-ink)"/><path d="M770 430V540" stroke-width="8" stroke-linecap="round" stroke-linejoin="round" stroke="var(--n-ink)"/><path d="M810 430V540" stroke-width="8" stroke-linecap="round" stroke-linejoin="round" stroke="var(--n-ink)"/><path d="M318 430H456M684 430H824" stroke-width="10" stroke-linecap="round" stroke-linejoin="round" stroke="var(--n-ink)"/><path d="M880 540H0V620H880V540Z" fill="var(--n-ink)"/><path d="M170 240V540" stroke-width="14" stroke-linecap="round" stroke-linejoin="round" stroke="var(--n-ink)"/><path d="M130 120H210L196 240H144L130 120Z" fill="var(--n-ink)"/><path d="M146 136H194L184 224H156L146 136Z" fill="var(--n-screen)"/><path d="M122 120L170 80L218 120H122Z" fill="var(--n-ink)"/>',
  's1-art-02': '<path d="M840 50H280V540H840V50Z" fill="var(--n-blue-soft)"/><path d="M840 50H280V76H840V50Z" fill="var(--n-line-input)"/><path d="M610 250H320V470H610V250Z" fill="var(--n-ink)"/><path d="M400 426C430.928 426 456 400.928 456 370C456 339.072 430.928 314 400 314C369.072 314 344 339.072 344 370C344 400.928 369.072 426 400 426Z" fill="var(--n-screen)"/><path d="M400 336V370L424 384" stroke-width="8" stroke-linecap="round" stroke-linejoin="round" stroke="var(--n-ink)"/><path d="M490 470V420C490 380 570 380 570 420V470H490Z" fill="var(--n-line-input)"/><path d="M548 400H512V408H548V400Z" fill="var(--n-screen)"/><path d="M610 470H320V484H610V470Z" fill="var(--n-screen)"/><path d="M790 250H660V540H790V250Z" fill="var(--n-blue)"/><path d="M766 280H684V400H766V280Z" fill="var(--n-blue-soft)"/><path d="M772 438C776.418 438 780 434.418 780 430C780 425.582 776.418 422 772 422C767.582 422 764 425.582 764 430C764 434.418 767.582 438 772 438Z" fill="var(--n-screen)"/><path d="M300 150H365V230C365 266 300 266 300 230V150Z" fill="var(--n-blue)"/><path d="M365 150H430V230C430 266 365 266 365 230V150Z" fill="var(--n-screen)"/><path d="M430 150H495V230C495 266 430 266 430 230V150Z" fill="var(--n-blue)"/><path d="M495 150H560V230C560 266 495 266 495 230V150Z" fill="var(--n-screen)"/><path d="M560 150H625V230C625 266 560 266 560 230V150Z" fill="var(--n-blue)"/><path d="M625 150H690V230C690 266 625 266 625 230V150Z" fill="var(--n-screen)"/><path d="M690 150H755V230C755 266 690 266 690 230V150Z" fill="var(--n-blue)"/><path d="M755 150H820V230C820 266 755 266 755 230V150Z" fill="var(--n-screen)"/><path d="M880 540H0V620H880V540Z" fill="var(--n-ink)"/><path d="M280 120H150V160" stroke-width="12" stroke-linecap="round" stroke-linejoin="round" stroke="var(--n-ink)"/><path d="M150 224C168.778 224 184 208.778 184 190C184 171.222 168.778 156 150 156C131.222 156 116 171.222 116 190C116 208.778 131.222 224 150 224Z" fill="var(--n-line-input)"/><path d="M112 284C130.778 284 146 268.778 146 250C146 231.222 130.778 216 112 216C93.2223 216 78 231.222 78 250C78 268.778 93.2223 284 112 284Z" fill="var(--n-line-input)"/><path d="M188 284C206.778 284 222 268.778 222 250C222 231.222 206.778 216 188 216C169.222 216 154 231.222 154 250C154 268.778 169.222 284 188 284Z" fill="var(--n-line-input)"/>',
  's1-art-03': '<path d="M120 330L470 90V500L120 330Z" fill="var(--n-screen)"/><path d="M0 540H880V620H0V540Z" fill="var(--n-ink)"/><path d="M590 540C728.071 540 840 428.071 840 290C840 151.929 728.071 40 590 40C451.929 40 340 151.929 340 290C340 428.071 451.929 540 590 540Z" fill="var(--n-blue-soft)"/><path d="M590 522C718.13 522 822 418.13 822 290C822 161.87 718.13 58 590 58C461.87 58 358 161.87 358 290C358 418.13 461.87 522 590 522Z" fill="var(--n-ink)"/><path d="M786.1 351.5C791.07 351.5 795.1 347.471 795.1 342.5C795.1 337.529 791.07 333.5 786.1 333.5C781.129 333.5 777.1 337.529 777.1 342.5C777.1 347.471 781.129 351.5 786.1 351.5Z" fill="var(--n-blue-soft)"/><path d="M733.5 442.5C738.471 442.5 742.5 438.471 742.5 433.5C742.5 428.529 738.471 424.5 733.5 424.5C728.529 424.5 724.5 428.529 724.5 433.5C724.5 438.471 728.529 442.5 733.5 442.5Z" fill="var(--n-blue-soft)"/><path d="M642.5 495.1C647.471 495.1 651.5 491.07 651.5 486.1C651.5 481.129 647.471 477.1 642.5 477.1C637.529 477.1 633.5 481.129 633.5 486.1C633.5 491.07 637.529 495.1 642.5 495.1Z" fill="var(--n-blue-soft)"/><path d="M537.5 495.1C542.471 495.1 546.5 491.07 546.5 486.1C546.5 481.129 542.471 477.1 537.5 477.1C532.529 477.1 528.5 481.129 528.5 486.1C528.5 491.07 532.529 495.1 537.5 495.1Z" fill="var(--n-blue-soft)"/><path d="M446.5 442.5C451.471 442.5 455.5 438.471 455.5 433.5C455.5 428.529 451.471 424.5 446.5 424.5C441.529 424.5 437.5 428.529 437.5 433.5C437.5 438.471 441.529 442.5 446.5 442.5Z" fill="var(--n-blue-soft)"/><path d="M393.9 351.5C398.871 351.5 402.9 347.471 402.9 342.5C402.9 337.529 398.871 333.5 393.9 333.5C388.93 333.5 384.9 337.529 384.9 342.5C384.9 347.471 388.93 351.5 393.9 351.5Z" fill="var(--n-blue-soft)"/><path d="M393.9 246.5C398.871 246.5 402.9 242.471 402.9 237.5C402.9 232.529 398.871 228.5 393.9 228.5C388.93 228.5 384.9 232.529 384.9 237.5C384.9 242.471 388.93 246.5 393.9 246.5Z" fill="var(--n-blue-soft)"/><path d="M446.5 155.5C451.471 155.5 455.5 151.471 455.5 146.5C455.5 141.529 451.471 137.5 446.5 137.5C441.529 137.5 437.5 141.529 437.5 146.5C437.5 151.471 441.529 155.5 446.5 155.5Z" fill="var(--n-blue-soft)"/><path d="M537.5 102.9C542.471 102.9 546.5 98.871 546.5 93.9004C546.5 88.9298 542.471 84.9004 537.5 84.9004C532.529 84.9004 528.5 88.9298 528.5 93.9004C528.5 98.871 532.529 102.9 537.5 102.9Z" fill="var(--n-blue-soft)"/><path d="M642.5 102.9C647.471 102.9 651.5 98.871 651.5 93.9004C651.5 88.9298 647.471 84.9004 642.5 84.9004C637.529 84.9004 633.5 88.9298 633.5 93.9004C633.5 98.871 637.529 102.9 642.5 102.9Z" fill="var(--n-blue-soft)"/><path d="M733.5 155.5C738.471 155.5 742.5 151.471 742.5 146.5C742.5 141.529 738.471 137.5 733.5 137.5C728.529 137.5 724.5 141.529 724.5 146.5C724.5 151.471 728.529 155.5 733.5 155.5Z" fill="var(--n-blue-soft)"/><path d="M786.1 246.5C791.07 246.5 795.1 242.471 795.1 237.5C795.1 232.529 791.07 228.5 786.1 228.5C781.129 228.5 777.1 232.529 777.1 237.5C777.1 242.471 781.129 246.5 786.1 246.5Z" fill="var(--n-blue-soft)"/><path d="M590 460C683.888 460 760 383.888 760 290C760 196.112 683.888 120 590 120C496.112 120 420 196.112 420 290C420 383.888 496.112 460 590 460Z" fill="var(--n-blue)"/><path d="M590 418C660.692 418 718 360.692 718 290C718 219.308 660.692 162 590 162C519.308 162 462 219.308 462 290C462 360.692 519.308 418 590 418Z" fill="var(--n-ink)"/><path d="M689 279H491C484.925 279 480 283.925 480 290C480 296.075 484.925 301 491 301H689C695.075 301 700 296.075 700 290C700 283.925 695.075 279 689 279Z" fill="var(--n-screen)"/><path d="M649.026 370.237L550.026 198.764C546.989 193.502 540.261 191.7 535 194.737C529.739 197.775 527.936 204.502 530.974 209.764L629.974 381.237C633.011 386.498 639.739 388.3 645 385.263C650.261 382.225 652.064 375.498 649.026 370.237Z" fill="var(--n-screen)"/><path d="M550.026 381.237L649.026 209.764C652.064 204.502 650.261 197.775 645 194.737C639.739 191.7 633.011 193.502 629.974 198.764L530.974 370.237C527.936 375.498 529.739 382.225 535 385.263C540.261 388.3 546.989 386.498 550.026 381.237Z" fill="var(--n-screen)"/><path d="M590 324C608.778 324 624 308.778 624 290C624 271.222 608.778 256 590 256C571.222 256 556 271.222 556 290C556 308.778 571.222 324 590 324Z" fill="var(--n-blue-soft)"/><path d="M164 496H246L260 540H150L164 496Z" fill="var(--n-blue)"/><path d="M280 496H362L376 540H266L280 496Z" fill="var(--n-blue)"/><path d="M222 448H304L318 492H208L222 448Z" fill="var(--n-blue-soft)"/><path d="M74 300H150L158 372H66L74 300Z" fill="var(--n-ink)"/><path d="M92 314H134L138 358H88L92 314Z" fill="var(--n-screen)"/><path d="M84 300C84 262 140 262 140 300" stroke-width="9" stroke="var(--n-ink)"/><path d="M112 372V540" stroke-width="12" stroke="var(--n-ink)"/>',
  's1-art-04': '<path d="M446 44H54V476H446V44Z" fill="var(--n-blue-soft)"/><path d="M426 64H74V456H426V64Z" fill="var(--n-ink)"/><path d="M100 99C104.971 99 109 94.9706 109 90C109 85.0294 104.971 81 100 81C95.0294 81 91 85.0294 91 90C91 94.9706 95.0294 99 100 99Z" fill="var(--n-screen)"/><path d="M160 136C163.314 136 166 133.314 166 130C166 126.686 163.314 124 160 124C156.686 124 154 126.686 154 130C154 133.314 156.686 136 160 136Z" fill="var(--n-screen)"/><path d="M215 86C218.314 86 221 83.3137 221 80C221 76.6863 218.314 74 215 74C211.686 74 209 76.6863 209 80C209 83.3137 211.686 86 215 86Z" fill="var(--n-screen)"/><path d="M120 199C124.971 199 129 194.971 129 190C129 185.029 124.971 181 120 181C115.029 181 111 185.029 111 190C111 194.971 115.029 199 120 199Z" fill="var(--n-screen)"/><path d="M200 216C203.314 216 206 213.314 206 210C206 206.686 203.314 204 200 204C196.686 204 194 206.686 194 210C194 213.314 196.686 216 200 216Z" fill="var(--n-screen)"/><path d="M290 106C293.314 106 296 103.314 296 100C296 96.6863 293.314 94 290 94C286.686 94 284 96.6863 284 100C284 103.314 286.686 106 290 106Z" fill="var(--n-screen)"/><path d="M350 159C354.971 159 359 154.971 359 150C359 145.029 354.971 141 350 141C345.029 141 341 145.029 341 150C341 154.971 345.029 159 350 159Z" fill="var(--n-screen)"/><path d="M400 91C403.314 91 406 88.3137 406 85C406 81.6863 403.314 79 400 79C396.686 79 394 81.6863 394 85C394 88.3137 396.686 91 400 91Z" fill="var(--n-screen)"/><path d="M380 226C383.314 226 386 223.314 386 220C386 216.686 383.314 214 380 214C376.686 214 374 216.686 374 220C374 223.314 376.686 226 380 226Z" fill="var(--n-screen)"/><path d="M300 214C304.971 214 309 209.971 309 205C309 200.029 304.971 196 300 196C295.029 196 291 200.029 291 205C291 209.971 295.029 214 300 214Z" fill="var(--n-screen)"/><path d="M95 306C98.3137 306 101 303.314 101 300C101 296.686 98.3137 294 95 294C91.6863 294 89 296.686 89 300C89 303.314 91.6863 306 95 306Z" fill="var(--n-screen)"/><path d="M170 296C173.314 296 176 293.314 176 290C176 286.686 173.314 284 170 284C166.686 284 164 286.686 164 290C164 293.314 166.686 296 170 296Z" fill="var(--n-screen)"/><path d="M225 359C229.971 359 234 354.971 234 350C234 345.029 229.971 341 225 341C220.029 341 216 345.029 216 350C216 354.971 220.029 359 225 359Z" fill="var(--n-screen)"/><path d="M110 406C113.314 406 116 403.314 116 400C116 396.686 113.314 394 110 394C106.686 394 104 396.686 104 400C104 403.314 106.686 406 110 406Z" fill="var(--n-screen)"/><path d="M190 436C193.314 436 196 433.314 196 430C196 426.686 193.314 424 190 424C186.686 424 184 426.686 184 430C184 433.314 186.686 436 190 436Z" fill="var(--n-screen)"/><path d="M275 299C279.971 299 284 294.971 284 290C284 285.029 279.971 281 275 281C270.029 281 266 285.029 266 290C266 294.971 270.029 299 275 299Z" fill="var(--n-screen)"/><path d="M405 306C408.314 306 411 303.314 411 300C411 296.686 408.314 294 405 294C401.686 294 399 296.686 399 300C399 303.314 401.686 306 405 306Z" fill="var(--n-screen)"/><path d="M268 456C268 412 296 392 340 392C384 392 412 412 412 456H268Z" fill="var(--n-line-input)"/><path d="M340 390C362.091 390 380 372.091 380 350C380 327.909 362.091 310 340 310C317.909 310 300 327.909 300 350C300 372.091 317.909 390 340 390Z" fill="var(--n-blue-soft)"/><path d="M296 344C296 288 384 288 384 344H296Z" fill="var(--n-line-input)"/><path d="M290 345H390" stroke-width="12" stroke-linecap="round" stroke-linejoin="round" stroke="var(--n-line-input)"/><path d="M330 365C332.761 365 335 362.761 335 360C335 357.239 332.761 355 330 355C327.239 355 325 357.239 325 360C325 362.761 327.239 365 330 365Z" fill="var(--n-ink)"/><path d="M356 365C358.761 365 361 362.761 361 360C361 357.239 358.761 355 356 355C353.239 355 351 357.239 351 360C351 362.761 353.239 365 356 365Z" fill="var(--n-ink)"/><path d="M338 378H352" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" stroke="var(--n-ink)"/><path d="M257 64H243V456H257V64Z" fill="var(--n-blue-soft)"/><path d="M426 247H74V261H426V247Z" fill="var(--n-blue-soft)"/><path d="M466 476H34V496H466V476Z" fill="var(--n-blue-soft)"/><path d="M880 540H0V620H880V540Z" fill="var(--n-ink)"/><path d="M575 215H745L840 320L660 540L480 320L575 215Z" fill="var(--n-blue)"/><path d="M575 215L610 320H480L575 215Z" fill="var(--n-blue-soft)"/><path d="M745 215L710 320H840L745 215Z" fill="var(--n-blue-soft)"/><path d="M660 215L610 320H710L660 215Z" fill="var(--n-screen)"/><path d="M610 320H710L660 540L610 320Z" fill="var(--n-blue-soft)"/><path d="M660 170V110M520 205L478 162M800 205L842 162" stroke-width="14" stroke-linecap="round" stroke-linejoin="round" stroke="var(--n-screen)"/>',
};
const PEOPLE = {
  s1_holmes: '<path d="M100 158H140V214C130 226 110 226 100 214V158Z" fill="var(--n-blue-soft)"/><path d="M120 176C145.405 176 166 151.823 166 122C166 92.1766 145.405 68 120 68C94.5949 68 74 92.1766 74 122C74 151.823 94.5949 176 120 176Z" fill="var(--n-blue-soft)"/><path d="M18 280C18 226 58 204 98 200C106 214 134 214 142 200C182 204 222 226 222 280H18Z" fill="var(--n-ink)"/><path d="M98 200L120 232L142 200L154 208L130 250L120 240L110 250L86 208L98 200Z" fill="var(--n-screen)"/><path d="M103 127C105.761 127 108 124.761 108 122C108 119.239 105.761 117 103 117C100.239 117 98 119.239 98 122C98 124.761 100.239 127 103 127Z" fill="var(--n-ink)"/><path d="M137 127C139.761 127 142 124.761 142 122C142 119.239 139.761 117 137 117C134.239 117 132 119.239 132 122C132 124.761 134.239 127 137 127Z" fill="var(--n-ink)"/><path d="M92 108L112 110M128 110L148 108" stroke-width="5" stroke-linecap="round" stroke="var(--n-ink)"/><path d="M112 150L136 152L166 166" stroke-width="6" stroke-linecap="round" stroke-linejoin="round" stroke="var(--n-ink)"/><path d="M158 154H182L180 178C176 184 164 184 160 178L158 154Z" fill="var(--n-ink)"/><path d="M65.9996 98C63.9996 48 91.9996 24 120 24C148 24 176 48 174 98H65.9996Z" fill="var(--n-blue)"/><path d="M120 24V92" stroke-width="5" stroke="var(--n-ink)"/><path d="M40 112C60 88 92 82 120 82C148 82 180 88 200 112C172 100 146 98 120 98C94 98 68 100 40 112Z" fill="var(--n-ink)"/>',
  s1_watson: '<path d="M100 158H140V214C130 226 110 226 100 214V158Z" fill="var(--n-blue-soft)"/><path d="M120 176C145.405 176 166 151.823 166 122C166 92.1766 145.405 68 120 68C94.5949 68 74 92.1766 74 122C74 151.823 94.5949 176 120 176Z" fill="var(--n-blue-soft)"/><path d="M18 280C18 226 58 204 98 200C106 214 134 214 142 200C182 204 222 226 222 280H18Z" fill="var(--n-blue)"/><path d="M98 200L120 236L142 200L150 206L134 252H106L90 206L98 200Z" fill="var(--n-screen)"/><path d="M120 226L106 216V238L120 226ZM120 226L134 216V238L120 226Z" fill="var(--n-ink)"/><path d="M103 127C105.761 127 108 124.761 108 122C108 119.239 105.761 117 103 117C100.239 117 98 119.239 98 122C98 124.761 100.239 127 103 127Z" fill="var(--n-ink)"/><path d="M137 127C139.761 127 142 124.761 142 122C142 119.239 139.761 117 137 117C134.239 117 132 119.239 132 122C132 124.761 134.239 127 137 127Z" fill="var(--n-ink)"/><path d="M96 148C104 138 114 138 120 143C126 138 136 138 144 148C136 152 126 151 120 148C114 151 104 152 96 148Z" fill="var(--n-ink)"/><path d="M76.0002 92C74.0002 52 94.0002 34 120 34C146 34 166 52 164 92H76.0002Z" fill="var(--n-ink)"/><path d="M165 78H75V91H165V78Z" fill="var(--n-line-input)"/><path d="M181.5 90H58.5C54.9101 90 52 92.9101 52 96.5C52 100.09 54.9101 103 58.5 103H181.5C185.09 103 188 100.09 188 96.5C188 92.9101 185.09 90 181.5 90Z" fill="var(--n-ink)"/>',
  s1_jones: '<path d="M100 158H140V214C130 226 110 226 100 214V158Z" fill="var(--n-blue-soft)"/><path d="M120 176C145.405 176 166 151.823 166 122C166 92.1766 145.405 68 120 68C94.5949 68 74 92.1766 74 122C74 151.823 94.5949 176 120 176Z" fill="var(--n-blue-soft)"/><path d="M18 280C18 226 58 204 98 200C106 214 134 214 142 200C182 204 222 226 222 280H18Z" fill="var(--n-ink)"/><path d="M90 203C104 222 136 222 150 203L152 216C138 234 102 234 88 216L90 203Z" fill="var(--n-line-input)"/><path d="M120 252C123.314 252 126 249.314 126 246C126 242.686 123.314 240 120 240C116.686 240 114 242.686 114 246C114 249.314 116.686 252 120 252Z" fill="var(--n-screen)"/><path d="M120 274C123.314 274 126 271.314 126 268C126 264.686 123.314 262 120 262C116.686 262 114 264.686 114 268C114 271.314 116.686 274 120 274Z" fill="var(--n-screen)"/><path d="M103 127C105.761 127 108 124.761 108 122C108 119.239 105.761 117 103 117C100.239 117 98 119.239 98 122C98 124.761 100.239 127 103 127Z" fill="var(--n-ink)"/><path d="M137 127C139.761 127 142 124.761 142 122C142 119.239 139.761 117 137 117C134.239 117 132 119.239 132 122C132 124.761 134.239 127 137 127Z" fill="var(--n-ink)"/><path d="M96 148C104 138 114 138 120 143C126 138 136 138 144 148C136 152 126 151 120 148C114 151 104 152 96 148Z" fill="var(--n-ink)"/><path d="M74 92C72 40 92 14 120 14C148 14 168 40 166 92H74Z" fill="var(--n-ink)"/><path d="M62 104C74 88 96 84 120 84C144 84 166 88 178 104C160 98 140 96 120 96C100 96 80 98 62 104Z" fill="var(--n-line-input)"/><path d="M120 38L127 52L142 54L131 64L134 79L120 72L106 79L109 64L98 54L113 52L120 38Z" fill="var(--n-screen)"/><path d="M120 17C123.866 17 127 13.866 127 10C127 6.13401 123.866 3 120 3C116.134 3 113 6.13401 113 10C113 13.866 116.134 17 120 17Z" fill="var(--n-ink)"/>',
  s1_spalding: '<path d="M100 158H140V214C130 226 110 226 100 214V158Z" fill="var(--n-blue-soft)"/><path d="M120 176C145.405 176 166 151.823 166 122C166 92.1766 145.405 68 120 68C94.5949 68 74 92.1766 74 122C74 151.823 94.5949 176 120 176Z" fill="var(--n-blue-soft)"/><path d="M18 280C18 226 58 204 98 200C106 214 134 214 142 200C182 204 222 226 222 280H18Z" fill="var(--n-line-input)"/><path d="M98 200C104 216 136 216 142 200L152 204L146 280H94L88 204L98 200Z" fill="var(--n-screen)"/><path d="M96 238H144" stroke-width="6" stroke="var(--n-line-input)"/><path d="M103 127C105.761 127 108 124.761 108 122C108 119.239 105.761 117 103 117C100.239 117 98 119.239 98 122C98 124.761 100.239 127 103 127Z" fill="var(--n-ink)"/><path d="M137 127C139.761 127 142 124.761 142 122C142 119.239 139.761 117 137 117C134.239 117 132 119.239 132 122C132 124.761 134.239 127 137 127Z" fill="var(--n-ink)"/><path d="M108 150C118 154 128 152 136 144" stroke-width="5" stroke-linecap="round" stroke="var(--n-ink)"/><path d="M71.9999 124C69.9999 104 73.9999 90 81.9999 84L83.9999 122L71.9999 124ZM168 124C170 104 166 90 158 84L156 122L168 124Z" fill="var(--n-ink)"/><path d="M59.9998 92C57.9998 58 87.9998 44 124 46C160 48 184 66 186 90C150 80 99.9998 80 59.9998 92Z" fill="var(--n-ink)"/><path d="M60 91.9999C92 77.9999 130 77.9999 150 83.9999L146 97.9999C120 89.9999 88 91.9999 66 99.9999L60 91.9999Z" fill="var(--n-line-input)"/>',
  s1_hudson: '<path d="M120 67C133.807 67 145 55.8071 145 42C145 28.1929 133.807 17 120 17C106.193 17 95 28.1929 95 42C95 55.8071 106.193 67 120 67Z" fill="var(--n-line-input)"/><path d="M68.0002 132C62.0002 84 86.0002 56 120 56C154 56 178 84 172 132C172 150 160 158 152 158H88.0002C80.0002 158 68.0002 150 68.0002 132Z" fill="var(--n-line-input)"/><path d="M100 158H140V214C130 226 110 226 100 214V158Z" fill="var(--n-blue-soft)"/><path d="M120 176C145.405 176 166 151.823 166 122C166 92.1766 145.405 68 120 68C94.5949 68 74 92.1766 74 122C74 151.823 94.5949 176 120 176Z" fill="var(--n-blue-soft)"/><path d="M18 280C18 226 58 204 98 200C106 214 134 214 142 200C182 204 222 226 222 280H18Z" fill="var(--n-line)"/><path d="M98 200C104 216 136 216 142 200L160 206C150 238 90 238 80 206L98 200Z" fill="var(--n-screen)"/><path d="M120 243C124.971 243 129 238.971 129 234C129 229.029 124.971 225 120 225C115.029 225 111 229.029 111 234C111 238.971 115.029 243 120 243Z" fill="var(--n-blue)"/><path d="M103 127C105.761 127 108 124.761 108 122C108 119.239 105.761 117 103 117C100.239 117 98 119.239 98 122C98 124.761 100.239 127 103 127Z" fill="var(--n-ink)"/><path d="M137 127C139.761 127 142 124.761 142 122C142 119.239 139.761 117 137 117C134.239 117 132 119.239 132 122C132 124.761 134.239 127 137 127Z" fill="var(--n-ink)"/><path d="M117 122C117 129.732 110.732 136 103 136C95.268 136 89 129.732 89 122C89 114.268 95.268 108 103 108C110.732 108 117 114.268 117 122Z" stroke-width="4" stroke="var(--n-ink)"/><path d="M151 122C151 129.732 144.732 136 137 136C129.268 136 123 129.732 123 122C123 114.268 129.268 108 137 108C144.732 108 151 114.268 151 122Z" stroke-width="4" stroke="var(--n-ink)"/><path d="M117 122H123" stroke-width="4" stroke="var(--n-ink)"/><path d="M108 148C114 154 126 154 132 148" stroke-width="5" stroke-linecap="round" stroke="var(--n-ink)"/><path d="M74 118C76 84 96 68 120 68C144 68 164 84 166 118C156 98 140 88 120 88C100 88 84 98 74 118Z" fill="var(--n-line-input)"/>',
  s1_wilson: '<path d="M72 116C83.0457 116 92 107.046 92 96C92 84.9543 83.0457 76 72 76C60.9543 76 52 84.9543 52 96C52 107.046 60.9543 116 72 116Z" fill="var(--n-blue)"/><path d="M84 92C96.1503 92 106 82.1503 106 70C106 57.8497 96.1503 48 84 48C71.8497 48 62 57.8497 62 70C62 82.1503 71.8497 92 84 92Z" fill="var(--n-blue)"/><path d="M108 77C120.703 77 131 66.7025 131 54C131 41.2975 120.703 31 108 31C95.2975 31 85 41.2975 85 54C85 66.7025 95.2975 77 108 77Z" fill="var(--n-blue)"/><path d="M134 77C146.703 77 157 66.7025 157 54C157 41.2975 146.703 31 134 31C121.297 31 111 41.2975 111 54C111 66.7025 121.297 77 134 77Z" fill="var(--n-blue)"/><path d="M156 92C168.15 92 178 82.1503 178 70C178 57.8497 168.15 48 156 48C143.85 48 134 57.8497 134 70C134 82.1503 143.85 92 156 92Z" fill="var(--n-blue)"/><path d="M168 116C179.046 116 188 107.046 188 96C188 84.9543 179.046 76 168 76C156.954 76 148 84.9543 148 96C148 107.046 156.954 116 168 116Z" fill="var(--n-blue)"/><path d="M140 158H100V218H140V158Z" fill="var(--n-blue-soft)"/><path d="M18 280C18 226 52 200 92 200H148C188 200 222 226 222 280H18Z" fill="var(--n-line-input)"/><path d="M88 200L120 252L152 200H88Z" fill="var(--n-screen)"/><path d="M120 178C146.51 178 168 153.823 168 124C168 94.1766 146.51 70 120 70C93.4903 70 72 94.1766 72 124C72 153.823 93.4903 178 120 178Z" fill="var(--n-blue-soft)"/><path d="M92 96C99.732 96 106 89.732 106 82C106 74.268 99.732 68 92 68C84.268 68 78 74.268 78 82C78 89.732 84.268 96 92 96Z" fill="var(--n-blue)"/><path d="M118 91C126.284 91 133 84.2843 133 76C133 67.7157 126.284 61 118 61C109.716 61 103 67.7157 103 76C103 84.2843 109.716 91 118 91Z" fill="var(--n-blue)"/><path d="M146 96C153.732 96 160 89.732 160 82C160 74.268 153.732 68 146 68C138.268 68 132 74.268 132 82C132 89.732 138.268 96 146 96Z" fill="var(--n-blue)"/><path d="M80 115C80 111.134 76.866 108 73 108C69.134 108 66 111.134 66 115V141C66 144.866 69.134 148 73 148C76.866 148 80 144.866 80 141V115Z" fill="var(--n-blue)"/><path d="M174 115C174 111.134 170.866 108 167 108C163.134 108 160 111.134 160 115V141C160 144.866 163.134 148 167 148C170.866 148 174 144.866 174 141V115Z" fill="var(--n-blue)"/><path d="M103 127C105.761 127 108 124.761 108 122C108 119.239 105.761 117 103 117C100.239 117 98 119.239 98 122C98 124.761 100.239 127 103 127Z" fill="var(--n-ink)"/><path d="M137 127C139.761 127 142 124.761 142 122C142 119.239 139.761 117 137 117C134.239 117 132 119.239 132 122C132 124.761 134.239 127 137 127Z" fill="var(--n-ink)"/><path d="M102 148C110 158 130 158 138 148" stroke-width="6" stroke-linecap="round" stroke-linejoin="round" stroke="var(--n-ink)"/><path d="M120 214L98 202V228L120 214Z" fill="var(--n-ink)"/><path d="M120 214L142 202V228L120 214Z" fill="var(--n-ink)"/><path d="M120 221C123.314 221 126 218.314 126 215C126 211.686 123.314 209 120 209C116.686 209 114 211.686 114 215C114 218.314 116.686 221 120 221Z" fill="var(--n-ink)"/>',
};

const svg = (w, h, inner, cls, label) => `<svg class="${cls}" viewBox="0 0 ${w} ${h}" fill="none" ${label ? `role="img" aria-label="${esc(label)}"` : 'aria-hidden="true"'}>${inner}</svg>`;

/** 화면에 보이는 이야기 이름은 원작 이름 */
export const STORY_NAME = { 1: '셜록 홈즈', 2: '춘향전', 3: '흥부전', 4: '80일간의 세계일주', 5: '톰 소여의 모험', 6: '봄봄' };
export const storyName = (season) => STORY_NAME[season?.n ?? season] ?? season?.title ?? '이야기';
/** 곧은 작은따옴표를 여닫는 따옴표로 */
export const curly = (s) => String(s ?? '').replace(/'([^']*)'/g, '‘$1’');
export const nkCover = (n, cls = '') => svg(320, 200, COVERS[n] ?? COVERS[1], `nk-cover${cls ? ` ${cls}` : ''}`);
/** 장면 그림. 아직 그림이 없는 장면은 그 이야기의 표지를 크게 놓는다 */
export function nkScene(artId, n) {
  const floor = '<path d="M0 540H880V620H0Z" fill="var(--n-ink)"/>';
  return svg(880, 620, SCENES[artId] ?? `<g transform="translate(80 98) scale(2.25)">${COVERS[n] ?? COVERS[1]}</g>${floor}`, 'nk-scene');
}

/* 인물: 피그마 인물과 같은 틀(목 · 얼굴 · 어깨 · 눈)에 머리 모양과 옷만 바꾼다 */
const INK = 'var(--n-ink)'; const BLUE = 'var(--n-blue)'; const GRAY = 'var(--n-line-input)'; const PALE = 'var(--n-line)'; const WHITE = 'var(--n-screen)'; const SKIN = 'var(--n-blue-soft)';
const fill = (d, c) => `<path d="${d}" fill="${c}"/>`;
const line = (d, c, w = 5) => `<path d="${d}" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const dot = (x, y, r, c) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/>`;
const BACK = {
  long: (c) => fill('M68 120C62 62 88 44 120 44C152 44 178 62 172 120C172 160 180 190 172 220H68C60 190 68 160 68 120Z', c),
  bun: (c, pin) => `<ellipse cx="120" cy="172" rx="42" ry="22" fill="${c}"/>${line('M70 180H170', pin, 8)}${fill('M68 132C62 84 86 56 120 56C154 56 178 84 172 132C172 150 160 158 152 158H88C80 158 68 150 68 132Z', c)}`,
  up: (c) => `${dot(120, 46, 28, c)}${fill('M68 132C62 84 86 56 120 56C154 56 178 84 172 132C172 150 160 158 152 158H88C80 158 68 150 68 132Z', c)}`,
  braid: (c) => fill('M68 132C62 84 86 56 120 56C154 56 178 84 172 132C172 150 160 158 152 158H88C80 158 68 150 68 132Z', c),
};
const FRONT = {
  part: (c) => fill('M73 124C70 82 94 60 120 60C146 60 170 82 167 124C164 102 144 90 120 72C96 90 76 102 73 124Z', c),
  short: (c) => fill('M72 114C64 70 92 50 124 52C156 52 176 74 168 114C163 98 152 90 138 89C116 92 94 88 81 98C76 102 74 108 72 114Z', c),
  side: (c) => fill('M72 118C62 74 84 46 122 48C158 46 180 74 168 118C164 98 150 86 104 82C92 92 78 100 72 118Z', c),
  knot: (c) => `${dot(120, 42, 16, c)}${fill('M72 112C70 76 94 56 120 56C146 56 170 76 168 112C154 92 138 84 120 84C102 84 86 92 72 112Z', c)}`,
};
const HAT = {
  gat: () => `${line('M76 104C84 154 104 188 120 192C136 188 156 154 164 104', INK, 3)}${fill('M8 92C42 74 198 74 232 92C200 110 40 110 8 92Z', INK)}${fill('M82 90L91 26C104 18 136 18 149 26L158 90C140 97 100 97 82 90Z', INK)}${fill('M83 80L84 70C104 77 136 77 156 70L157 80C138 88 102 88 83 80Z', GRAY)}`,
  samo: () => `<ellipse cx="42" cy="72" rx="32" ry="13" fill="${GRAY}"/><ellipse cx="198" cy="72" rx="32" ry="13" fill="${GRAY}"/>${fill('M74 100C68 62 84 46 100 44V30C112 18 128 18 140 30V44C156 46 172 62 166 100C140 88 100 88 74 100Z', INK)}`,
  flat: (c) => `${fill('M60 92C58 58 88 44 124 46C160 48 184 66 186 90C150 80 100 80 60 92Z', c)}${fill('M60 92C92 78 130 78 150 84L146 98C120 90 88 92 66 100L60 92Z', INK)}`,
  bowler: (c) => `${fill('M76 92C74 52 94 34 120 34C146 34 166 52 164 92H76Z', c)}${fill('M75 78H165V91H75Z', INK)}${line('M58 97H182', c, 13)}`,
  band: (c) => line('M74 106C94 92 146 92 166 106', c, 10),
  scarf: (c) => `${fill('M68 112C64 70 90 50 120 50C150 50 176 70 172 112C150 92 90 92 68 112Z', c)}${fill('M168 104L196 122L186 140L166 118Z', c)}`,
};
const COLLAR = {
  shirt: () => fill('M98 200L120 232L142 200L154 208L130 250L120 240L110 250L86 208Z', WHITE),
  tie: () => `${fill('M98 200L120 236L142 200L154 210L128 262H112L86 210Z', WHITE)}${fill('M112 226H128L124 238L130 272L120 280L110 272L116 238Z', INK)}`,
  hanbok: (c) => `${line('M140 204L116 240', WHITE, 13)}${line('M98 204L132 262', WHITE, 13)}${line('M134 262L128 280M134 262L152 280', c, 9)}`,
  round: (c) => `${fill('M98 200C104 216 136 216 142 200L160 206C150 238 90 238 80 206Z', WHITE)}${dot(120, 234, 9, c)}`,
  fur: () => fill('M84 203C100 226 140 226 156 203L168 222C148 252 92 252 72 222Z', WHITE),
  apron: () => `${fill('M98 200C104 216 136 216 142 200L152 204L146 280H94L88 204Z', WHITE)}${line('M98 238H142', GRAY, 6)}`,
  beads: () => [[92, 210], [102, 220], [114, 226], [126, 226], [138, 220], [148, 210]].map(([x, y]) => dot(x, y, 6, WHITE)).join(''),
};
const FACE = {
  smile: () => line('M108 148C114 155 126 155 132 148', INK),
  grin: () => fill('M100 144C106 166 134 166 140 144C128 150 112 150 100 144Z', INK),
  flat: () => line('M109 151H131', INK),
  worry: () => line('M108 154C114 147 126 147 132 154', INK),
  stache: (c) => fill('M96 148C104 138 114 138 120 143C126 138 136 138 144 148C136 152 126 151 120 148C114 151 104 152 96 148Z', c),
  beard: (c) => `${fill('M75 130C78 178 100 200 120 200C140 200 162 178 165 130C156 146 146 148 138 143C126 138 114 138 102 143C94 148 84 146 75 130Z', c)}${line('M110 156H130', SKIN)}`,
};
const goatee = (c) => fill('M109 168C111 194 129 194 131 168C125 173 115 173 109 168Z', c);
const brows = (hard) => (hard ? line('M90 104L113 112M127 112L150 104', INK, 7) : line('M93 108L112 107M128 107L147 108', INK, 4));
const DRESS = {
  s1_baker: { coat: GRAY, hat: 'bowler', hatC: INK, collar: 'tie', mouth: 'beard', mouthC: INK },
  s1_merchant: { coat: BLUE, front: 'short', hair: INK, collar: 'apron', mouth: 'grin', brow: 1 },
  s1_ryder: { coat: INK, front: 'side', hair: GRAY, collar: 'tie', mouth: 'worry', brow: 1 },
  s1_helen: { coat: GRAY, back: 'long', front: 'part', hair: INK, collar: 'round', accent: BLUE, mouth: 'worry' },
  s1_roylott: { coat: INK, front: 'side', hair: INK, collar: 'shirt', mouth: 'stache', mouthC: INK, hard: 1 },
  s1_king: { coat: BLUE, front: 'side', hair: INK, collar: 'fur', mouth: 'stache', mouthC: INK, mask: 1 },
  s1_irene: { coat: INK, back: 'up', front: 'part', hair: BLUE, collar: 'beads', mouth: 'smile', brow: 1 },
  s1_youth: { coat: GRAY, front: 'short', hair: INK, hat: 'flat', hatC: BLUE, collar: 'shirt', mouth: 'smile' },
  s2_chunhyang: { coat: BLUE, back: 'braid', front: 'part', hair: INK, collar: 'hanbok', accent: INK, mouth: 'smile', braid: WHITE, brow: 1 },
  s2_mongryong: { coat: GRAY, hat: 'gat', collar: 'hanbok', accent: BLUE, mouth: 'smile', brow: 1 },
  s2_bangja: { coat: PALE, front: 'knot', hair: INK, hat: 'band', hatC: BLUE, collar: 'hanbok', accent: BLUE, mouth: 'grin', brow: 1 },
  s2_hyangdan: { coat: GRAY, back: 'braid', front: 'part', hair: INK, collar: 'hanbok', accent: BLUE, mouth: 'smile', braid: BLUE },
  s2_wolmae: { coat: INK, back: 'bun', front: 'part', hair: GRAY, pin: BLUE, collar: 'hanbok', accent: BLUE, mouth: 'flat', brow: 1 },
  s2_byeon: { coat: BLUE, hat: 'samo', collar: 'hanbok', accent: INK, mouth: 'stache', mouthC: INK, hard: 1, goatee: 1 },
  s3_heungbu: { coat: PALE, front: 'knot', hair: INK, hat: 'band', hatC: GRAY, collar: 'hanbok', accent: GRAY, mouth: 'smile', brow: 1 },
  s3_nolbu: { coat: INK, hat: 'gat', collar: 'hanbok', accent: BLUE, mouth: 'stache', mouthC: INK, hard: 1, goatee: 1 },
  s3_heungbu_wife: { coat: GRAY, back: 'bun', front: 'part', hair: INK, pin: BLUE, collar: 'hanbok', accent: BLUE, mouth: 'smile', brow: 1 },
  s3_nolbu_wife: { coat: BLUE, back: 'bun', front: 'part', hair: INK, pin: GRAY, collar: 'hanbok', accent: INK, mouth: 'flat', hard: 1 },
  s3_peddler: { coat: GRAY, front: 'short', hair: INK, hat: 'scarf', hatC: BLUE, collar: 'hanbok', accent: INK, mouth: 'smile' },
  s3_trickster: { coat: BLUE, front: 'knot', hair: INK, hat: 'band', hatC: WHITE, collar: 'hanbok', accent: WHITE, mouth: 'grin', hard: 1 },
};
function drawPerson(o) {
  return [
    o.back ? BACK[o.back](o.hair, o.pin) : '',
    fill('M100 158H140V214C130 226 110 226 100 214V158Z', SKIN),
    fill('M18 280C18 226 58 204 98 200C106 214 134 214 142 200C182 204 222 226 222 280H18Z', o.coat),
    o.collar ? COLLAR[o.collar](o.accent) : '',
    '<ellipse cx="120" cy="122" rx="46" ry="54" fill="var(--n-blue-soft)"/>',
    o.mask ? fill('M72 106C88 98 152 98 168 106V128C156 142 132 138 120 126C108 138 84 142 72 128Z', INK) : '',
    dot(103, 122, 5, o.mask ? WHITE : INK), dot(137, 122, 5, o.mask ? WHITE : INK),
    o.mask ? '' : (o.hard || o.brow ? brows(o.hard) : ''),
    o.mouth ? FACE[o.mouth](o.mouthC ?? INK) : '',
    o.goatee ? goatee(INK) : '',
    o.front ? FRONT[o.front](o.hair) : '',
    o.hat ? HAT[o.hat](o.hatC) : '',
    o.braid ? `${line('M168 136C188 166 182 204 182 238', INK, 16)}${fill('M170 238H194L200 266L182 257L164 266Z', o.braid)}` : '',
  ].join('');
}
const PLAIN = { coat: GRAY, front: 'short', hair: INK, collar: 'shirt', mouth: 'smile' };
export const nkPerson = (id, label = '') => svg(240, 280, PEOPLE[id] ?? drawPerson(DRESS[id] ?? PLAIN), 'nk-person', label);
export const nkFace = (id, { cls = '', label = '' } = {}) => `<div class="nk-face${cls ? ` ${cls}` : ''}" data-face>${nkPerson(id, label)}</div>`;

/* ───────── 소리 물결 ───────── */
const letters = (s) => [...String(s ?? '').replace(/[^가-힣0-9A-Za-z\s]/g, ' ').replace(/\s+/g, ' ').trim()];
/** 말 한 줄의 물결 점. turns: 한 글자에 몇 번 흔들리는지. 같은 말은 늘 같은 모양 */
function talkShape(text, turns) {
  const cs = letters(text); const list = cs.length ? cs : ['아'];
  const amp = list.map((c) => (c === ' ' ? 0.1 : 0.5 + ((c.charCodeAt(0) * 7919) % 100) / 200));
  const n = Math.min(2600, Math.round(list.length * turns * 30)); const pts = [];
  for (let i = 0; i <= n; i += 1) {
    const x = i / n; const t = x * list.length; const k = Math.min(list.length - 1, Math.floor(t)); const u = t - k;
    const a = turns >= 3
      ? amp[k] * (0.1 + 0.9 * Math.sin(Math.PI * u) ** 0.8)
      : (u < 0.5 ? amp[Math.max(0, k - 1)] * (0.5 - u) + amp[k] * (0.5 + u) : amp[k] * (1.5 - u) + amp[Math.min(list.length - 1, k + 1)] * (u - 0.5));
    pts.push([x, a * Math.sin(t * turns * Math.PI * 2) * Math.min(1, x * 40, (1 - x) * 40)]);
  }
  return pts;
}
const W = 1000; const H = 200;
const path = (pts) => pts.map(([x, y], i) => `${i ? 'L' : 'M'}${(x * W).toFixed(1)} ${(H / 2 - y * (H / 2 - 4)).toFixed(1)}`).join('');
const waveSvg = (d, cls) => `<svg class="${cls}" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><path d="${d}"/></svg>`;
function wave(text, { turns = 5, from = 0, to = 1, style = '', cls = '', noise = false } = {}) {
  const d = path(talkShape(text, turns));
  return `<span class="nk-wave${cls ? ` ${cls}` : ''}" data-from="${from}" data-to="${to}" style="--p:0;${style}">${noise ? waveSvg(path(talkShape(`${text}${text}`, turns).map(([x, y]) => [x, Math.max(-1, Math.min(1, y * 1.25 + 0.12 * Math.sin(x * 160)))])), 'nk-wave__noise') : ''}${waveSvg(d, 'nk-wave__rest')}${waveSvg(d, 'nk-wave__played')}</span>`;
}
/** 낱말마다 한 줄. 글자 수만큼 길게. 낱말이 많으면 짧은 이웃끼리 묶어 다섯 줄까지만 */
export function nkWordWaves(text) {
  let words = letters(text).join('').split(' ').filter(Boolean);
  if (!words.length) words = ['아'];
  while (words.length > 5) {
    let best = 0;
    for (let i = 1; i < words.length - 1; i += 1) if (words[i].length + words[i + 1].length < words[best].length + words[best + 1].length) best = i;
    words.splice(best, 2, `${words[best]} ${words[best + 1]}`);
  }
  const most = Math.max(4, ...words.map((w) => w.length)); const all = words.reduce((s, w) => s + w.length, 0);
  let done = 0;
  return `<div class="nk-waves" data-wave role="img" aria-label="소리 물결">${words.map((w) => {
    const from = done / all; done += w.length;
    return wave(w, { turns: w.length > 6 ? 4 : 5, from, to: done / all, style: `width:${((w.length / most) * 100).toFixed(1)}%` });
  }).join('')}</div>`;
}
/** 한 줄로 길게. noise: 둘레 소리를 연하게 깔기 */
export function nkLineWave(text, { noise = false, cls = '' } = {}) {
  const len = letters(text).length || 1;
  return `<div class="nk-linewave${cls ? ` ${cls}` : ''}" data-wave role="img" aria-label="소리 물결">${wave(text, { turns: Math.max(0.9, Math.min(4, 28 / len)), noise })}</div>`;
}
/** 물결에 들려준 만큼 파랑 칠하기. p 0~1 */
export function paintWave(root, p) {
  root?.querySelectorAll('.nk-wave').forEach((w) => {
    const a = Number(w.dataset.from); const b = Number(w.dataset.to);
    w.style.setProperty('--p', Math.max(0, Math.min(1, (p - a) / (b - a))).toFixed(4));
  });
}
/** 나눈 말 한 줄의 물결(마침 화면). 누가 한 말인지 색으로 */
export const nkSaidWave = (text, me, share) => `<span class="nk-said${me ? ' is-me' : ''}" style="flex-grow:${share}">${waveSvg(path(talkShape(text, Math.min(1, 13 / (letters(text).length || 1)))), 'nk-said__line')}</span>`;

/* ───────── 들려주기 ───────── */
/** 한 마디를 들려주며 p(0~1)를 알려 준다. 브라우저가 소리를 막으면 onEnd(false) */
export function nkVoice() {
  let raf = 0; let timer = 0; let on = false; let seq = 0;
  const halt = () => { seq += 1; on = false; cancelAnimationFrame(raf); clearTimeout(timer); };
  return {
    isPlaying: () => on,
    stop() { const was = on; halt(); if (was) stopTts(); },
    play(text, { rate = Number(listenSpeed()) || 1, onP, onEnd } = {}) {
      stopTts(); halt(); on = true; const me = seq;
      let dur = (getKnownDuration(text) || Math.max(0.7, String(text).length * 0.17)) / rate;
      const t0 = performance.now();
      const finish = (ok) => { if (me !== seq || !on) return; halt(); onP?.(ok ? 1 : 0); onEnd?.(ok); };
      const arm = () => { clearTimeout(timer); timer = setTimeout(() => finish(true), Math.max(0, dur * 1000 - (performance.now() - t0)) + 60); };
      const step = (now) => { if (me !== seq || !on) return; const p = Math.min(1, (now - t0) / 1000 / dur); onP?.(reducedMotion() ? 1 : p); if (p < 1) raf = requestAnimationFrame(step); };
      raf = requestAnimationFrame(step); arm();
      say(text, { rate, onDuration: (d) => { if (me === seq && on && d > 0) { dur = d / rate; arm(); } } }).then((r) => { if (r?.blocked) finish(false); });
    },
  };
}

/* ───────── 틀 ───────── */
/** 위쪽 줄: X · 제목 · 진행 · 지난 말 */
export const nkTop = ({ title, href, value, max }) => `<header class="nk-top">${nQuit({ href })}<h1 class="nk-top__title n-t-card">${esc(title)}</h1>${nProgress({ value, max, id: 'nk-progress' })}<button type="button" class="nk-past n-t-sub-b" id="nk-past" aria-haspopup="dialog">${nIcon('talk')}<span>지난 말</span></button></header>`;
/** 들을 차례예요 · 말할 차례예요 */
export const nkTurn = (icon, text) => `<h2 class="nk-turn n-t-title" tabindex="-1">${nIcon(icon)}<span>${esc(text)}</span></h2>`;
/** 소리 이름표 */
export const NK_TAG = '<span class="nk-tag n-t-sub n-c-sub">기계 생성 음성</span>';
/** 고르면 켜져 있는 단추 (입 모양 · 글자) */
export const nkToggle = ({ id, label, on }) => `<button type="button" class="n-btn nk-toggle"${at({ id, 'aria-pressed': String(!!on) })}><span>${esc(label)}</span></button>`;

/** 옆에서(휴대폰은 아래에서) 나오는 창. 닫기는 X */
export function nkSide({ title, body, anchor, cls = '', onClose }) {
  const o = openPanel({ title, body, width: 520, dim: true, onClose: () => { anchor?.setAttribute('aria-expanded', 'false'); onClose?.(); } });
  anchor?.setAttribute('aria-expanded', 'true');
  o.over.classList.add('nk-side'); if (cls) o.over.classList.add(cls);
  nkCloseX(o);
  return o;
}
/** 창의 '닫기' 글자를 X 단추로 */
export function nkCloseX(o) {
  const b = o.win.querySelector('.n-win__close');
  if (b) { b.className = 'n-sq is-quit'; b.setAttribute('aria-label', '닫기'); b.innerHTML = nIcon('close'); }
}
/** 지난 말 창. rows: [{who, text, me}] */
export function openPast({ rows, anchor }) {
  const voice = nkVoice(); let cur = null;
  const off = () => { cur?.classList.remove('is-playing'); cur = null; };
  const o = nkSide({
    title: '지난 말', anchor, onClose: () => { voice.stop(); },
    body: rows.length ? `<ul class="nk-past__list">${rows.map((r, i) => `<li class="nk-past__row"><div><p class="n-t-sub n-c-sub">${esc(r.who)}</p><p class="n-t-card">${esc(curly(r.text))}</p></div>${r.me ? '' : `<button type="button" class="n-sq nk-past__play" data-i="${i}" aria-label="${esc(`${r.who} 말 듣기`)}">${nIcon('start', { cls: 'n-round__go' })}${nIcon('stop', { cls: 'n-round__stop' })}</button>`}</li>`).join('')}</ul>` : '<p class="n-t-body n-c-sub">아직 나눈 말이 없어요</p>',
  });
  o.win.addEventListener('click', (e) => {
    const b = e.target.closest('[data-i]'); if (!b) return;
    if (b === cur) { voice.stop(); off(); return; }
    off(); cur = b; b.classList.add('is-playing');
    voice.play(rows[Number(b.dataset.i)].text, { onEnd: off });
  });
  const list = o.win.querySelector('.nk-past__list'); if (list) list.scrollTop = list.scrollHeight;
  return o;
}

/* ───────── 말하기 (점수 없이 말해 보기만) ───────── */
/** 말하기 단추: 누르면 녹음(빨강, 멈추기), 다시 누르면 끝. 마이크를 못 쓰면 단추가 '다음'이 된다 */
export function bindSay(btn, note, { onDone, onStart }) {
  let rec = null; let busy = false; let dead = false; let open = true;
  const label = (t) => { btn.querySelector('span').textContent = t; };
  const finish = () => { if (dead) return; rec?.cancel(); rec = null; onDone(); };
  const click = async () => {
    if (busy || dead) return;
    if (rec) { finish(); return; }
    if (!open) { onDone(); return; }
    busy = true; onStart?.();
    const m = await import('../speak-rec.js').catch(() => null);
    const r = m ? await m.openMic() : { error: 'error' };
    busy = false;
    if (dead) { r.stream?.getTracks().forEach((t) => t.stop()); return; }
    if (!r.error) { try { rec = m.startRecording(r.stream, { onAutoStop: finish }); } catch { r.stream.getTracks().forEach((t) => t.stop()); r.error = 'error'; } }
    if (r.error) {
      open = false; btn.classList.remove('is-recording'); btn.querySelector('.n-ico')?.remove(); label('다음');
      btn.parentElement.querySelector('.nk-skip')?.setAttribute('hidden', ''); // 하는 일이 같아진 단추는 치운다
      note.hidden = false; note.textContent = r.error === 'denied' ? '마이크를 허용하지 않아서 녹음은 쉬어요' : '마이크를 쓸 수 없어서 녹음은 쉬어요';
      return;
    }
    btn.classList.remove('is-main'); btn.classList.add('is-recording'); label('멈추기');
  };
  btn.addEventListener('click', click);
  return () => { dead = true; rec?.cancel(); rec = null; btn.removeEventListener('click', click); };
}
export const nkSayButton = (cls = '') => `${nButton({ label: '말하기 시작', kind: 'main', icon: 'mic', id: 'nk-say', cls })}`;
