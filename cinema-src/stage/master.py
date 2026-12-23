"""Assemble the four original chess chapters with fading lower-third titles.
Run "python master.py" after run.sh and audio synthesis. Requires FFmpeg with
libass, libx264, Playfair Display Bold and Open Sans Bold.
"""
from pathlib import Path
import json,os,subprocess,wave
from math import cos,pi
os.chdir(Path(__file__).resolve().parent)
data=[('walk',102,'ХОД БЕЗ ВЗЯТИЯ','Шаг ладьи'),('ram',132,'ЛАДЬЯ × ПЕШКА','Таран'),
      ('fort',222,'ЛАДЬЯ × СЛОН','Прорыв'),('feint',279,'СЛОН × ЛАДЬЯ','Финт')]
fps=30
def stamp(f):
 t=(f*100)//fps
 return f'{t//360000}:{(t//6000)%60:02}:{(t//100)%60:02}.{t%100:02}'
def event(t0,t1,style,text,layer=3):
 return f'Dialogue: {layer},{stamp(t0)},{stamp(t1)},{style},,0,0,0,,{text}\n'
def tag(x,y,align,col,extra=''):
 return '{\\an%d\\pos(%d,%d)\\1c&H%s&%s\\fad(94,284)}'%(align,x,y,col,extra)
header="""[Script Info]
ScriptType: v4.00+
PlayResX: 1280
PlayResY: 720
ScaledBorderAndShadow: yes
YCbCr Matrix: TV.709

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Big,Playfair Display,58,&H00FFFFFF,&H00FFFFFF,&H88201A14,&H88000000,-1,0,0,0,100,100,0,0,1,0.8,0,1,0,0,0,1
Style: Meta,Open Sans,23,&H00FFFFFF,&H00FFFFFF,&H88201A14,&H88000000,-1,0,0,0,100,100,1.65,0,1,0.5,0,1,0,0,0,1
Style: Band,Open Sans,15,&H00FFFFFF,&H00FFFFFF,&H88201A14,&H88000000,0,0,0,0,100,100,0,0,1,0,0,7,0,0,0,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""
def run():
 out=Path('../output/Chess-Duels-II.mp4')
 out.parent.mkdir(exist_ok=True,parents=True)
 ass=Path('work/chapters.ass')
 labels=[]
 start=0
 cmd=['ffmpeg','-nostdin','-y','-hide_banner','-loglevel','error','-filter_complex_threads','3']
 for idx,(key,count,label,title) in enumerate(data,1):
  frames=Path('work')/(key+'frames')
  assert sorted(f.name for f in frames.glob('*.png'))==[f'{i:03d}.png' for i in range(count)]
  audio='../sfx/'+key+'.wav'
  with wave.open(audio,'rb') as w:
   assert (w.getnframes(),w.getframerate(),w.getnchannels(),w.getsampwidth())==(1600*count,48000,2,2)
  cmd+=['-threads','2','-framerate',str(fps),'-start_number','0','-i',str(frames/'%03d.png'),'-i',audio]
  stop=start+52
  for q in range(78):
   alpha=255-int(202*(.5-.5*cos(pi*q/77)))
   labels.append(event(start,stop,'Band',tag(0,486+q*3,7,'1F1011','\\p1\\1a&H%02X&'%alpha)+'m 0 0 l 1280 0 1280 3 0 3',0))
  labels.append(event(start,stop,'Meta',tag(56,592,4,'8AD2FF')+f'{idx:02d}    /    '+label))
  labels.append(event(start,stop,'Big',tag(54,646,4,'E7F6FF')+title))
  start+=count
 assert start==735
 ass.write_text(header+''.join(labels),encoding='utf-8')
 cmd+=['-filter_complex','[0:v][1:a][2:v][3:a][4:v][5:a][6:v][7:a]concat=n=4:v=1:a=1[x][y];[x]ass=work/chapters.ass,format=yuv420p[v]',
       '-map','[v]','-map','[y]','-threads','5','-c:v','libx264','-r',str(fps),'-crf','15','-preset','fast',
       '-c:a','aac','-b:a','224k','-movflags','+faststart','-metadata','title=Живые шахматы • Дуэли',str(out)]
 subprocess.run(cmd,check=True)
 probe=json.loads(subprocess.check_output(['ffprobe','-v','error','-show_entries','stream=codec_name,width,height,nb_frames,sample_rate,channels,avg_frame_rate,start_time,duration','-of','json',str(out)]))
 video,audio=probe['streams']
 assert (video['codec_name'],video['width'],video['height'],video['nb_frames'],video['avg_frame_rate'])==('h264',1280,720,'735','30/1')
 assert (audio['codec_name'],audio['sample_rate'],audio['channels'])==('aac','48000',2)
 assert all(float(stream['start_time'])==0 and abs(float(stream['duration'])-24.5)<.0001 for stream in (video,audio))
 print(out.resolve(),out.stat().st_size,probe)
if __name__=='__main__':run()
