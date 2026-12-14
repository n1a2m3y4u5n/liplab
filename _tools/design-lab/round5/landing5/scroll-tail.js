
/* 스크롤 자리가 곧 영상의 재생 자리다. 멈추면 그 장면 그대로 멈추고, 올리면 거꾸로 간다.
   단위는 화면 높이. 머무는 구간 사이에 바뀌는 구간이 하나씩 있다 */
const LEN=[['hold',0,.8],['turn',1,.6],['hold',1,1.3],['turn',2,.6],['hold',2,.8]];
const TOTAL=LEN.reduce((s,l)=>s+l[2],0),START_AT=[0,1.4,3.3],MID=[1.1,3];
document.getElementById('run').style.height=`${(1+TOTAL)*100}vh`;
document.getElementById('next').textContent='여기부터 아래쪽 내용이 이어져요. 아직 만들기 전이에요.';
function at(p){let s=0;for(const [kind,i,n] of LEN){if(p<s+n||i===2&&kind==='hold')return {kind,i,u:clamp((p-s)/n),s,e:s+n};s+=n}}
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
const soft=t=>.5-.5*Math.cos(Math.PI*clamp(t));

/* 건반: 구간 전체가 6.3초짜리 연주 한 번이다 */
const SONG=TUNE.slice(0,12),PLAY=START+BEAT*7.5+DOWNT+STAY+UPT;
const hold=(i,t)=>{let v=0;for(const [k,b] of SONG)if(k===i){const u=t-START-b*BEAT;v=Math.max(v,soft(u/DOWNT)*(1-soft((u-DOWNT-STAY)/UPT)))}return v};
const flowed=(i,t)=>{let v=0;for(const [k,b] of SONG)if(k===i)v+=clamp(t-START-b*BEAT,0,DOWNT+STAY+UPT);return v*4.5};
const sayFlow=u=>soft((u-.16)/.3)+soft((u-.58)/.3);
const MOUTH=[1,.64,1.04,.66,1];
function mouthAt(u){const q=clamp(u)*4,i=Math.min(3,Math.floor(q));return lerp(MOUTH[i],MOUTH[i+1],soft(q-i))}

/* p 자리의 그림. 시간은 쓰지 않는다 */
function frame(p){
 const c=at(p),turn=c.kind==='turn',a=turn?c.i-1:c.i,b=c.i,u=c.u,t=b===1&&!turn?u*PLAY:0;
 const press=J.map((k,i)=>b===1&&!turn?(reduced?+REST3.includes(k):hold(i,t)):0);
 J.forEach((_,i)=>drift[i]=b===1&&!turn?flowed(i,t):0);
 draw({a,b,t:turn?u:1,fa:a===0?(a===b?u:1):a===2?sayFlow(u):0,fb:b===0?u:b===2&&!turn?sayFlow(u):0,
  shown:WORD.map((_,j)=>reduced||a!==0||b!==0?1:j?lerp(.3,1,soft((u-j*.19)/.12)):1),press,ph:1.2+Math.max(0,p-MID[1])*18,
  prog:[clamp(p/MID[0]),clamp((p-MID[0])/(MID[1]-MID[0])),clamp((p-MID[1])/(TOTAL-MID[1]))]})}

/* 휠 한 칸의 뚝뚝 끊김만 풀어 준다. 스크롤이 멈추면 곧바로 따라잡고 멈춘다 */
let P=0,raf=0,last=0;
const read=()=>clamp(scrollY/innerHeight,0,TOTAL);
const TOP=.42;
const follow=(p,s,dt)=>{const g=Math.abs(s-p),m=Math.min(g*(1-Math.exp(-dt*3.2)),dt*Math.max(TOP,g*1.1-.24));return p+Math.sign(s-p)*m};
function tick(dt){
 let s=read();if(reduced)s=START_AT[s<MID[0]?0:s<MID[1]?1:2]+.001;
 P=reduced?s:follow(P,s,dt);if(Math.abs(P-s)<4e-4)P=s;frame(P);return P!==s}
function loop(t){const dt=clamp((t-last)/1000||0,0,1);last=t;raf=tick(dt)?requestAnimationFrame(loop):0}
function kick(){if(!raf){last=performance.now();raf=requestAnimationFrame(loop)}}
function go(i){scrollTo({top:Math.ceil(START_AT[i]*innerHeight)+(i?2:0),behavior:reduced?'auto':'smooth'})}
function fit(){const w=document.documentElement.clientWidth,s=Math.min(w/1440,innerHeight/900);document.getElementById('fit').style.transform=`scale(${s}) translate(-50%,-50%)`;P=read();frame(P);kick()}
addEventListener('scroll',kick,{passive:true});addEventListener('resize',fit);
document.fonts.load('800 100px P','안녕하세요').then(fit);
</script>
</body>
</html>
