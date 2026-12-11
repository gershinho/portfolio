from PIL import Image,ImageDraw
import math,subprocess
from pathlib import Path
im=Image.open('dist/coffee-sketch.png').convert('RGB')
upper=im.crop((24,0,279,251)).convert('RGBA')
mask=Image.new('L',im.size);ImageDraw.Draw(mask).polygon([(25,0),(278,0),(278,161),(223,166),(187,250),(168,250),(116,214),(111,250),(100,250),(107,193),(122,159),(29,159)],fill=255)
upper.putalpha(mask.crop((24,0,279,251)))
W,H=760,704
bg=Image.new('RGB',(W,H),'white')
# Reuse the actual tabletop and pedestal.
bg.paste(im.crop((262,239,535,312)),(377,337))
bg.paste(im.crop((387,302,429,523)),(502,400))
bg.paste(im.crop((318,500,530,550)),(433,598))
def ink(d,pts,w=7):
 d.line(pts,fill='#151515',width=w,joint='curve')
 for x,y in pts:d.ellipse((x-w/2,y-w/2,x+w/2,y+w/2),fill='#151515')
d=ImageDraw.Draw(bg)
for pts in [[(115,326),(194,308),(201,335),(121,354),(115,326)],[(128,374),(203,351),(209,377),(136,400),(128,374)],[(125,347),(179,491),(257,642)],[(197,339),(225,434)],[(178,488),(261,447),(349,453),(314,484),(178,488)],[(318,481),(173,645)]]:ink(d,pts)
def smooth(q):return q*q*(3-2*q)
# One traveling phrase: step, cross behind, spring, knee lift, kick, land.
# Coordinates are relative to the dancer's center and the floor.
poses = [
 (0,0,-24,0,24,0,-3),(.13,9,32,0,-42,-28,6),
 (.25,0,7,0,-15,0,-4),(.37,27,-19,-8,25,-45,9),
 (.50,0,-38,0,38,0,-7),(.62,14,-59,0,29,-85,9),
 (.73,20,-76,0,108,-66,-10),(.84,0,48,0,-23,-29,5),
 (1,0,-24,0,24,0,-3)]
def sample(q):
 for a,b in zip(poses,poses[1:]):
  if q<=b[0]:
   f=smooth((q-a[0])/(b[0]-a[0]))
   return [i+(j-i)*f for i,j in zip(a[1:],b[1:])]
def frame(t):
 rise=smooth(min(1,max(0,(t-.55)/.85)))
 walk=max(0,t-1.4)
 half=3.75
 direction=int(walk/half)%2
 local=walk%half
 progress=min(1,local/3.12)
 turn=smooth(max(0,(local-3.12)/.63))
 angle=math.pi*(direction+turn)
 facing=math.cos(angle)
 travel=progress if direction==0 else 1-progress
 center=240+650*travel
 floor=693
 bounce,ax,ay,bx,by,tilt=sample((min(local,3.12)/1.04)%1)
 if local>=3.12:
  bounce=22*math.sin(math.pi*turn);ay=-35*math.sin(math.pi*turn)
 canvas=Image.new('RGB',(1200,764),'white')
 canvas.paste(bg,(0,58))
 dancer=Image.new('RGBA',(640,764))
 pen=ImageDraw.Draw(dancer)
 hip=(300,58+459*(1-rise)+(377-bounce)*rise)
 for j,(offset,lift) in enumerate([(ax,ay),(bx,by)]):
  fx=(404 if j==0 else 500)*(1-rise)+(300+offset)*rise
  fy=(684 if j==0 else 604)*(1-rise)+(floor+lift)*rise
  dx,dy=fx-hip[0],fy-hip[1];length=math.hypot(dx,dy)
  bend=math.sqrt(max(0,148**2-length**2/4))
  knee=((hip[0]+fx)/2+dy/length*bend,(hip[1]+fy)/2-dx/length*bend)
  ink(pen,[hip,knee,(fx,fy),(fx+38,fy+(3 if lift>=-40 else -12))],7)
 x,y=hip
 torso=Image.new('RGBA',dancer.size);td=ImageDraw.Draw(torso)
 ink(td,[(x,y),(x-5,y-79),(x+9,y-163)],7)
 torso.alpha_composite(upper,(round(x-90),round(y-360)))
 torso=torso.rotate(tilt*rise,resample=Image.Resampling.BICUBIC,center=hip)
 dancer.alpha_composite(torso)
 scale=max(.55,abs(facing))
 if facing<0:dancer=dancer.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
 dancer=dancer.resize((round(640*scale),764),Image.Resampling.LANCZOS)
 origin=(340 if facing<0 else 300)*scale
 canvas.paste(dancer,(round(center-origin),0),dancer)
 return canvas.resize((720,422),Image.Resampling.LANCZOS)
for name,start,count in [('rise',0,42),('pace',1.4,225)]:
 proc=subprocess.Popen(['ffmpeg','-loglevel','error','-y','-f','rawvideo','-pix_fmt','rgb24','-s','720x422','-r','30','-i','-','-c:v','libx264','-pix_fmt','yuv420p','-crf','16','-movflags','+faststart','dist/'+name+'.mp4'],stdin=subprocess.PIPE)
 for n in range(count):proc.stdin.write(frame(start+n/30).tobytes())
 proc.stdin.close();assert proc.wait()==0
frame(0).save('dist/seated.png')
