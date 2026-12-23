from pathlib import Path
import json
WORK=Path(__file__).resolve().parent/'work'
# Sounds and interaction windows. Exact contact positions computed during pose solve.
acts={
'walk':(102,[(6,'step',-.35),(24,'step',-.24),(42,'step',-.10),(60,'step',.04),(78,'step',.16),(93,'step',.25)]),
'ram':(132,[(4,'step',-.6),(12,'rush',-.53),(16,'step',-.39),(23,'step',-.24),(30,'swing',.39),(32,'step',-.19),(39,'shield',.07),(44,'slice',.32),(48,'step',-.14),(52,'dash',-.07),(59,'ram',.15),(69,'swing',.39),(77,'fall',.58),(84,'step',.1),(92,'parry',.68),(105,'win',.07),(116,'step',.28)]),
'fort':(222,[(3,'step',.52),(9,'dash',.42),(13,'step',.37),(20,'fake',.2),(26,'swing',.26),(31,'shield',-.15),(38,'step',-.31),(44,'dash',-.18),(52,'swing',-.1),(56,'dodge',.23),(60,'step',.3),(68,'slice',.14),(74,'body',-.21),(84,'step',-.44),(91,'step',.18),(99,'dash',.16),(104,'slice',.08),(110,'shield',-.23),(116,'swing',.06),(123,'parry',0.),(130,'step',-.14),(136,'rush',-.1),(141,'ram',.03),(148,'step',.38),(157,'swing',-.19),(165,'finish',.23),(173,'slice',.56),(185,'fall',.55),(193,'step',.14),(201,'win',0.),(212,'step',.23)]),
'feint':(279,[(5,'step',.65),(13,'rush',.58),(23,'step',.4),(29,'dash',.3),(36,'swing',.13),(42,'shield',-.08),(46,'step',-.28),(55,'swing',-.15),(61,'dodge',.3),(65,'step',.21),(71,'slice',.2),(77,'body',-.18),(84,'step',-.32),(95,'fake',.26),(103,'swing',-.1),(110,'parry',.05),(116,'step',-.25),(122,'rush',-.2),(131,'ram',.12),(141,'step',.54),(152,'step',.3),(160,'fake',.23),(166,'slice',.17),(170,'shield',-.10),(177,'dash',.14),(181,'swing',-.25),(187,'dodge',.18),(192,'step',.16),(201,'slice',.09),(209,'finish',-.08),(224,'step',-.34),(236,'fall',-.48),(247,'swing',.18),(254,'win',.21),(266,'step',.06)])
}
def events(name):return [dict(frame=t,kind=k,pan=p,point=[p,1,0]) for t,k,p in acts[name][1]]
if __name__=='__main__':
 for k,(size,_) in acts.items():(WORK/(k+'.json')).write_text(json.dumps(dict(frames=[{} for i in range(size)],events=events(k))))
