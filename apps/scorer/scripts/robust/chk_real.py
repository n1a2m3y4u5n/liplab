import sys, json, pickle; sys.path.insert(0,'.')
import numpy as np, fit_head as H
from fit_head import *
_cf=H.cand_feats; H.cand_feats=lambda r,n:_cf(r,n)[:,:14]
R2=load('robust2'); R1=load('robust'); null=null_stats(R2)
dev=[r for r in R2 if r['split']=='dev']; test=[r for r in R2 if r['split']=='test']
X,y,_=build(dev,null,True); mu,sd,p=fit(X,y,1.0)
sc=lambda r: float((((H.cand_feats(r,null)-mu)/sd)@p[:-1]+p[-1]).max())
tau=json.load(open('../../var/recheck_params_base_final.json',encoding='utf-8'))['tau']; print('tau',round(tau,3))
real=pickle.load(open('../../var/real_base.pkl','rb'))
for sp in ('zeroth-dev','zeroth-test'):
  for c in ('clean','phone_eq'):
    k=np.array([sc(r) for r in real[sp] if r['cond']==c]); print(sp,c,len(k),'FF %.1f%%'%(100*(k>tau).mean()),'q98 %.2f'%np.quantile(k,.98))
for nm,rows in (('test',test),('set1',R1)):
  for c in ('clean','phone','aac32','pink20','babble20'):
    rs=[r for r in rows if r['cond']==c]; k=np.array([sc(r) for r in rs if not r['wrong']]); w=np.array([sc(r) for r in rs if r['wrong']])
    print(nm,c,'AUC %.3f'%auc(w,k),'FF %.1f%% recall %.1f%%'%(100*(k>tau).mean(),100*(w>tau).mean()))
