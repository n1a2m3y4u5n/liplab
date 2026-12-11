// CS3 · 내 문의: 문의하기 화면을 '내 문의' 쪽으로 열어 둔다
import { view, bindContact } from './cs-contact.js';

export const nd = true;
export function render(ctx) { return view(ctx, 'mine'); }
export function mount(root, ctx) { return bindContact(root, ctx); }
