// CS2 · 문의를 보낸 뒤 (피그마 '접수 완료'): 따로 뜨는 화면 없이 문의하기 화면의 '내 문의'를 보여 준다
import { view, bindContact } from './cs-contact.js';

export const nd = true;
export const layout = 'sub';
export function render(ctx) { return view(ctx, 'mine'); }
export function mount(root, ctx) { return bindContact(root, ctx); }
