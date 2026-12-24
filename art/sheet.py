"""Puts pictures side by side, to compare them. python sheet.py out.png a.png b.png ... (one row; "/" starts a new row)"""
import sys
from PIL import Image
out,*names=sys.argv[1:]; rows=[[]]
for n in names: rows.append([]) if n=='/' else rows[-1].append(Image.open(n).convert('RGB'))
w=max(sum(i.width for i in r) for r in rows); h=sum(max(i.height for i in r) for r in rows); S=Image.new('RGB',(w,h)); y=0
for r in rows:
    x=0
    for i in r: S.paste(i,(x,y)); x+=i.width
    y+=max(i.height for i in r)
S.save(out)
