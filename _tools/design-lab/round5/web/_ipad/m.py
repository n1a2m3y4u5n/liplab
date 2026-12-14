import sys
from PIL import Image
names=sys.argv[2:]
ims=[Image.open(f's/{n}.png') for n in names]
cols=3; rows=(len(ims)+2)//3
W=Image.new('RGB',(683*cols,512*rows),'white')
for i,im in enumerate(ims):
    W.paste(im.resize((683,int(683*im.height/im.width))),((i%cols)*683,(i//cols)*512))
W.save(f's/{sys.argv[1]}.png')
