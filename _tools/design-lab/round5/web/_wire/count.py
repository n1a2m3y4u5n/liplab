import re,collections
rows=[l for l in open('inventory.md',encoding='utf8') if l.startswith('| ') and not l.startswith('| 화면') and not l.startswith('|---')]
b=collections.Counter(); a=collections.Counter()
for l in rows:
    c=[x.strip().strip('*') for x in l.strip().strip('|').split('|')]
    b[c[2]]+=1; a[c[3]]+=1
print('rows',len(rows)); print('전',dict(b)); print('후',dict(a))
