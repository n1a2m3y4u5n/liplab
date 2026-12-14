import { mk, login, driver, btns } from './lib.mjs';
const [,,W,H,name]=process.argv;
const t = await mk(name,{width:+W,height:+H}); const {page}=t; const d=driver(t);
await login(t,'qa-elder-1796901596761@example.test');
const dismiss=async()=>{ for(let k=0;k<3;k++){ await page.waitForTimeout(1500); const b=page.locator('button:has-text("이제 보지 않기")').locator('visible=true').first(); if(!(await b.isVisible().catch(()=>false))) break; await b.click({timeout:800}).catch(()=>{}); } };
const hash=()=>page.url().split('#')[1];
// 1 back navigation
await t.go('/today'); await dismiss();
await page.goto(page.url().split('#')[0]+'#/practice'); await page.waitForTimeout(800);
await page.goto(page.url().split('#')[0]+'#/cards'); await page.waitForTimeout(800);
await page.goBack(); await page.waitForTimeout(800); console.log('back1',hash());
await page.goBack(); await page.waitForTimeout(800); console.log('back2',hash());
await page.reload(); await page.waitForTimeout(2000); console.log('reload',hash(), await page.evaluate(()=>document.body.innerText.length));
// from practice->listen->back
await t.go('/practice'); await dismiss(); await page.locator('a[href="#/practice/listen"]').locator('visible=true').first().click().catch(()=>{}); await page.waitForTimeout(1500); await dismiss(); console.log('in',hash()); await page.goBack(); await page.waitForTimeout(1000); console.log('back from listen',hash());
// rapid taps on tabs
for(let i=0;i<10;i++){ await page.locator('nav a, [role=navigation] a').locator('visible=true').nth(i%5).click({timeout:800,noWaitAfter:true}).catch(()=>{}); }
await page.waitForTimeout(1500); console.log('after rapid',hash());
await d.show('rapid',120);
// double click start practice
await t.go('/today'); await dismiss();
await page.locator('a:has-text("듣기 5분 시작")').locator('visible=true').first().dblclick().catch(()=>{}); await page.waitForTimeout(1500); console.log('dbl',hash());
// settings: accessibility toggles
await t.go('/settings/accessibility'); await dismiss(); await d.show('acc',200);
await page.locator('button:has-text("더 크게")').locator('visible=true').first().click().catch(()=>console.log('no size btn')); await page.waitForTimeout(600);
console.log('font after:',await page.evaluate(()=>getComputedStyle(document.documentElement).fontSize+' '+(document.documentElement.getAttribute('data-font')||document.documentElement.className)));
await t.shot('big-font');
await t.go('/today'); await page.waitForTimeout(1000); await dismiss(); await t.shot('today-big'); console.log('hscroll today big',(await t.audit()).hscroll);
await page.reload(); await page.waitForTimeout(1500); console.log('font persists after reload:',await page.evaluate(()=>getComputedStyle(document.documentElement).fontSize));
// contact: empty, long
await t.go('/help/contact'); await dismiss();
await page.locator('button:has-text("보내기"), button[type=submit]').locator('visible=true').last().click().catch(()=>{}); await page.waitForTimeout(900); console.log('empty submit:',await page.evaluate(()=>document.body.innerText.match(/(입력|적어|써 주|확인)[^\n]{0,30}/g)));
await t.shot('contact-empty');
await page.fill('input[type=text]:visible','매우 긴 제목 '.repeat(30)).catch(()=>{});
await page.fill('textarea:visible','안녕하세요. 소리가 작게 들려요. '.repeat(40)).catch(()=>{});
console.log('hscroll long',(await t.audit()).hscroll); await t.shot('contact-long');
await page.locator('button:has-text("보내기"), button[type=submit]').locator('visible=true').last().click().catch(()=>{}); await page.waitForTimeout(2500); console.log('sent ->',hash(), await page.evaluate(()=>document.body.innerText.slice(0,120).replace(/\n+/g,' | ')));
await t.go('/help/inquiries'); await dismiss(); console.log('list:',await page.evaluate(()=>document.body.innerText.slice(0,200).replace(/\n+/g,' | '))); await t.shot('inquiries');
// account / logout / login
await t.go('/settings/account'); await dismiss(); await t.shot('account');
await page.locator('button:has-text("로그아웃")').locator('visible=true').first().click().catch(()=>console.log('no logout')); await page.waitForTimeout(2000); console.log('after logout',hash());
await t.go('/today'); await page.waitForTimeout(1500); console.log('today after logout',hash());
await login(t,'qa-elder-1796901596761@example.test'); console.log('relogin',hash());
const l=t.log.filter(x=>!/WebGL|preloaded|exhibit-config|Failed to load/.test(x)); if(l.length) console.log('LOG',l.slice(0,8).join('\n'));
await t.browser.close();
