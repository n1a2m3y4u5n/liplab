
/* ── 첫 화면 아래 ── */
{
const $=id=>document.getElementById(id),put=(par,n,at,txt)=>{const e=el(n,at,par);if(txt)e.textContent=txt;return e};
const INK=rgb(C.ink),BLUE=rgb(C.blue),DEEP=rgb(C.deep),SKY=rgb(C.sky),POINT=rgb(C.point),MID=rgb(C.mid);
/* 첫 화면의 입 모양을 아무 자리에나 그린다 */
const moved=(d,x)=>d.replace(/([MCZ ]?)(-?[\d.]+) (-?[\d.]+)/g,(m,p,a,b)=>`${p}${f1(+a-CX+x)} ${b}`);
function mouth(par,x,o){const g=put(par,'g',{}),u=put(g,'path',{fill:DEEP}),l=put(g,'path',{fill:BLUE,stroke:BLUE,'stroke-width':1.5}),h=put(g,'path',{fill:INK}),s=put(g,'path',{fill:'none',stroke:INK,'stroke-linecap':'round'});
 const set=q=>{u.setAttribute('d',moved(upperD(q),x));l.setAttribute('d',moved(lowerD(q),x));show(h,q.iu>=2);h.setAttribute('d',moved(holeD(q),x));
  show(s,q.iu<2);s.setAttribute('stroke-width',f1(q.w*.026));s.setAttribute('d',`M${f1(x-q.w*.84)} ${f1(q.cy)}C${f1(x-q.w*.4)} ${f1(q.cy+q.w*.045)} ${f1(x-q.w*.12)} ${f1(q.cy-q.w*.03)} ${f1(x)} ${f1(q.cy+q.w*.02)}C${f1(x+q.w*.12)} ${f1(q.cy-q.w*.03)} ${f1(x+q.w*.4)} ${f1(q.cy+q.w*.045)} ${f1(x+q.w*.84)} ${f1(q.cy)}`)};
 set(o);return set}
/* 소리 물결: 앞은 첫소리, 뒤는 모음 */
const wave=(x0,x1,y,fn)=>{let d='';const N=Math.round((x1-x0)*.8);for(let n=0;n<=N;n++){const t=n/N;d+=(n?'L':'M')+f1(lerp(x0,x1,t))+' '+f1(y+fn(t))}return d};
const vow=(t,A,k)=>A*Math.sin(t*k*6.2832)*Math.sin(Math.PI*Math.pow(t,.55));
const soft2=t=>.5-.5*Math.cos(Math.PI*clamp(t));
const stroke=(par,d,c,w)=>put(par,'path',{d,fill:'none',stroke:c,'stroke-width':w,'stroke-linecap':'round','stroke-linejoin':'round'});
const nasal=(x0,x1,y,h,n)=>wave(x0,x1,y,t=>t<.34?h*.26*Math.sin(t/.34*n*.5*6.2832):vow((t-.34)/.66,h,n));
const word=(par,c,x,y,s,f,a='middle')=>put(par,'text',{x,y:y+s*.366,'font-size':s,'font-weight':700,'text-anchor':a,fill:f,'letter-spacing':'-.04em'},c);

/* 1-왼쪽: 입은 다르고 물결은 같다 */
const eye=$('eyeArt');
const SHUT={cy:104,w:138,up:66,lo:74,iw:96,iu:0,il:0},OPEN={cy:104,w:128,up:88,lo:96,iw:84,iu:50,il:56};
mouth(eye,138,SHUT);mouth(eye,470,OPEN);
[[138,'마'],[470,'나']].forEach(([x,c])=>{word(eye,c,x,272,112,INK);stroke(eye,nasal(x-96,x+96,368,18,5),MID,5)});
/* 1-오른쪽: 물결은 다르고 입은 같다 */
const ear=$('earArt');
const soWave=wave(156,608,0,t=>t<.46?24*Math.sin(t/.46*9*6.2832):vow((t-.46)/.54,66,5));
[[96,'소'],[300,'조']].forEach(([y,c])=>{word(ear,c,-6,y,128,'#fff','start')});
stroke(ear,wave(156,378,96,t=>25*Math.sin(t*9*6.2832)*Math.min(1,t/.05)),SKY,9);
stroke(ear,wave(378,608,96,t=>vow(t,66,5)),'#fff',7);
stroke(ear,wave(156,286,300,t=>t<.42?2*Math.sin(t*20):62*Math.exp(-(t-.42)*4.2)*Math.sin((t-.42)/.58*3*6.2832)),POINT,9);
stroke(ear,wave(286,608,300,t=>vow(t,66,7)),'#fff',7);

/* 2: 한 줄로 이어지는 소리. 입을 지나 다시 소리가 된다 */
const flow2=$('flow'),Y=236;
const band=(x0,x1)=>nasal(x0,x1,Y,84,6).slice(1);
const LINE=`M-640 ${Y}L72 ${Y}L${band(72,412)}L${f1(1000)} ${Y}L${band(1000,1340)}L2080 ${Y}`;
const ghost=stroke(flow2,LINE,'#D9E7FF',12),ink2l=stroke(flow2,LINE,POINT,12);ink2l.setAttribute('pathLength',1);ink2l.setAttribute('stroke-dasharray','1 1');
const midMouth=mouth(flow2,704,{cy:Y,w:210,up:112,lo:124,iw:150,iu:0,il:0});
const box=(x,c,on)=>{const g=put(flow2,'g',{});put(g,'rect',{x:x+1,y:1,width:138,height:106,rx:16,fill:on?SKY:'#fff',stroke:on?SKY:'#D9E7FF','stroke-width':2});word(g,c,x+70,on?40:54,42,INK);
 if(on){put(g,'circle',{cx:x+33,cy:83,r:11,fill:BLUE});stroke(g,`M${x+28} 83l3.6 3.8 6.6-7.2`,'#fff',2.6);word(g,'맞았어요',x+86,83,17,INK)}return g};
box(56,'마');box(208,'나');box(984,'마');box(1136,'나');const pick=box(984,'마',true);
const mark=word(flow2,'마',704,0,0,'#fff');
function flowAt(u){ink2l.setAttribute('stroke-dashoffset',(1-lerp(.12,1,u)*(u<1?.89:1)).toFixed(4));
 const o=soft2((u-.42)/.16);midMouth({cy:Y,w:lerp(210,200,o),up:lerp(112,160,o),lo:lerp(124,170,o),iw:lerp(150,134,o),iu:lerp(0,100,o),il:lerp(0,108,o)});
 const s=132*lerp(.8,1,o);mark.setAttribute('font-size',f1(s));mark.setAttribute('y',f1(Y+4+s*.366));mark.setAttribute('opacity',soft2((u-.5)/.1));
 pick.setAttribute('opacity',soft2((u-.9)/.08))}

/* 3: 문장에서 쉬운 글자는 옅어지고, 어려운 ㅅ과 ㅈ 글자만 소리 물결과 함께 남는다 */
const lineBox=$('line'),CH=[],HARD={점:'j',심:'s',시:'s',장:'j',서:'s'};
['오늘 점심은','시장에서 먹어요'].forEach(row=>{const d=document.createElement('div');[...row].forEach(c=>{if(c===' '){d.append(' ');return}
 const s=document.createElement('span'),k=HARD[c];s.textContent=c;d.append(s);
 if(k){const v=el('svg',{viewBox:'0 0 156 38','aria-hidden':'true'},s);s.wv=stroke(v,k==='s'?wave(4,152,19,t=>13*Math.sin(t*7*6.2832)*Math.min(1,t/.08,(1-t)/.08)):wave(4,152,19,t=>t<.18?0:36*Math.exp(-(t-.18)*3.8)*Math.sin((t-.18)/.82*4*6.2832)),k==='s'?BLUE:POINT,9);s.wv.setAttribute('pathLength',1);s.wv.setAttribute('stroke-dasharray','1 2')}
 CH.push(s)});lineBox.append(d)});
const so=document.querySelector('#map .so');
function lineAt(u){CH.forEach((s,i)=>{const at=.06+i/CH.length*.62,k=soft2((u-at)/.14);
  if(s.wv){s.style.transform=`translateY(${(-.035*k).toFixed(4)}em)`;s.wv.setAttribute('stroke-dashoffset',(1-k).toFixed(4));s.wv.style.opacity=k>.01?1:0}else s.style.color=rgb(mixc(C.ink,C.sky,k))});
 const k=soft2((u-.84)/.14);so.style.opacity=k;so.style.transform=`translateY(${f1(14*(1-k))}px)`}
/* 4: 내가 답하는 소리 */
{const s=document.querySelector('.lines .me svg');stroke(s,wave(6,250,40,t=>30*Math.sin(t*7*6.2832)*Math.pow(Math.sin(Math.PI*t),.7)*(.62+.38*Math.sin(t*9+1))),POINT,8)}
/* 6 */
const QS=[
 ['청력검사나 치료를 해 주나요?','아니에요. 립랩은 듣기와 말하기를 연습하는 학습 도구예요.<br>청력이 궁금할 때는 병원에서 확인해 주세요.'],
 ['소리가 거의 안 들려도 쓸 수 있나요?','네. 입 모양을 읽는 연습부터 시작하면 돼요. 나오는 소리는 물결과 글자로도 보여요. 말하기 연습은 건너뛰어도 돼요.'],
 ['보청기나 인공와우를 낀 채로 해도 되나요?','네. 평소에 쓰는 그대로 하면 돼요. 소리 크기는 편하게 들리는 정도로 맞춰 주세요.'],
 ['연습에 나오는 목소리는 사람 목소리인가요?','기계 생성 음성이에요. 사람이 녹음한 목소리가 아니라 컴퓨터가 만든 목소리예요.'],
 ['내 목소리 녹음은 어디에 남나요?','남기지 않아요. 문장을 읽은 녹음은 결과를 알려 드린 뒤 바로 지워요.']];
$('qs').innerHTML=QS.map(([q,a],i)=>`<details${i?'':' open'}><summary>${q}<svg viewBox="0 0 28 28" aria-hidden="true"><path d="M6 10.5l8 8 8-8" fill="none" stroke="#101828" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg></summary><p>${a}</p></details>`).join('');

/* 7: 다문 입이 열리면서 안에 단추가 보인다 */
const ea=$('endArt'),endIn=document.querySelector('#end .in'),last7=mouth(ea,720,{...READ,cy:430,iu:0,il:0});
function endAt(u){const o=soft2(u);last7({cy:430,w:lerp(800,850,o),up:lerp(150,262,o),lo:lerp(170,274,o),iw:lerp(500,560,o),iu:lerp(0,176,o),il:lerp(0,186,o)});const v=soft2((u-.55)/.4);endIn.style.opacity=v;endIn.style.visibility=v<.02?'hidden':''}

/* 스크롤 자리로만 움직인다. [묶음, 시작할 때 화면 속 자리, 끝날 때 자리, 그리기] */
const PARTS=[[$('flow'),.92,.36,flowAt],[lineBox,.8,.34,lineAt],[$('end'),.75,.16,endAt]];
/* 창이 1200보다 좁으면 줄을 바꾸지 않고 1200짜리 화면을 통째로 줄여서 보여 준다 */
function shrink(){const z=Math.min(1,document.documentElement.clientWidth/1200);document.querySelectorAll('.b').forEach(n=>n.style.zoom=z<1?z.toFixed(4):'')}
shrink();
const cur=PARTS.map(()=>-1);let raf2=0,t2=0;
function aim([n,a,b]){const r=n.getBoundingClientRect();return clamp((innerHeight*a-r.top)/(innerHeight*(a-b)))}
function tick2(now){const dt=clamp((now-t2)/1000,0,1);t2=now;let more=false;
 PARTS.forEach((p,i)=>{const g=reduced?1:aim(p);let v=cur[i]<0||reduced?g:cur[i]+(g-cur[i])*(1-Math.exp(-dt*5));if(Math.abs(g-v)<.002)v=g;if(v!==cur[i]){cur[i]=v;p[3](v)}if(v!==g)more=true});
 raf2=more?requestAnimationFrame(tick2):0}
const kick2=()=>{if(!raf2){t2=performance.now();raf2=requestAnimationFrame(tick2)}};
addEventListener('scroll',kick2,{passive:true});addEventListener('resize',()=>{shrink();cur.fill(-1);kick2()});PARTS.forEach((p,i)=>p[3](cur[i]=reduced?1:aim(p)));
window.below={PARTS,cur};
}
