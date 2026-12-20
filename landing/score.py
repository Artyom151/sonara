# Original 80 BPM loop, four bars plus a resolving bar.
from math import sin,pi,exp,tanh
import random,array,sys
random.seed(26)
rate=48000
out=array.array('h')
for i in range(15*rate):
 t=i/rate
 p=t%3
 a=t%.75
 b=t%.375
 noise=random.uniform(-1,1)
 chord=[(146.83,220,277.18,329.63),(123.47,185,220,293.66),(98,146.83,185,246.94),(110,164.81,220,277.18),(146.83,220,277.18,329.63)][int(t/3)]
 bed=sum(sin(2*pi*f*t+.4*sin(3*t)) for f in chord)*.093*(1-exp(-p*5))*min(1,(3-p)*3)
 bass=.25*sin(pi*chord[0]*p)*min(1,20*p)*exp(-p*.8)
 kick=.35*sin(2*pi*(48*a+2*(1-exp(-a*38))))*exp(-a*15)
 tap=noise*.075*exp(-b*74)
 note=2*pi*chord[[2,1,3,2,0,3,2,1][int(p/.375)]]*2*b
 pluck=(sin(note)+.21*sin(note*2.01))*.13*exp(-b*10)*min(1,b*200)
 air=noise*.108*exp(-((p-2.87)/.23)**2)
 for side in (-1,1):
  value=bed+bass+kick+tap+pluck*(1+.56*side*sin(t*4))+air*(1+.7*side*sin(p*6))
  out.append(int(29500*tanh(value)*min(1,t*20,(15-t)*2)))
out.tofile(sys.stdout.buffer)
