import { createRequire } from 'module'; const require = createRequire('D:/work/liplab-next/apps/web/package.json');
const { chromium, webkit } = require('playwright');
for (const [n, bt, args] of [['d3d11', chromium, ['--use-angle=d3d11','--ignore-gpu-blocklist','--enable-gpu']], ['webkit', webkit, []]]) {
  const b = await bt.launch({ args, headless: true }); const p = await b.newPage();
  await p.goto('about:blank');
  console.log(n, await p.evaluate(() => { const gl = document.createElement('canvas').getContext('webgl2'); if(!gl) return 'nogl'; const e = gl.getExtension('WEBGL_debug_renderer_info'); return e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER); }));
  await b.close();
}
