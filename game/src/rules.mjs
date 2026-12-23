import { Chess, DEFAULT_POSITION } from 'chess.js';

export const PROMOTIONS = Object.freeze(['q', 'r', 'b', 'n']);
const square = s => typeof s === 'string' && /^[a-h][1-8]$/.test(s);
const opposite = side => side === 'w' ? 'b' : 'w';
const value = { p:100, n:315, b:330, r:500, q:920, k:20000 };

// Each demonstration is an ordinary legal capture. The same rules serve both
// exhibition and competitive play. Closer staging changes the actual position.
const scene = (id,title,from,to,position) =>
  Object.freeze({id,title,from,to,fen:position+' - - 0 1'});
export const DEMOS = Object.freeze([
  scene('ram',   'Таран',          'c2','c7','4k3/p1p2p2/8/8/8/8/2R2P1P/6K1 w'),
  scene('fort',  'Прорыв',         'b4','g4','4k3/p4p2/8/8/1R4b1/8/5P1P/6K1 w'),
  scene('feint', 'Финт',           'b7','g2','4k3/pb3p2/8/8/8/8/5PRP/6K1 b'),
  scene('breach','Разрыв ремня', 'a4','f4','4k3/p4p2/8/8/R4r2/8/5P1P/6K1 w'),
  scene('lance', 'Укол',           'e4','d5','4k3/p4p2/8/3p4/4P3/8/5P1P/6K1 w'),
  scene('ride',  'Наскок',         'f6','d5','4k3/p4p2/5n2/3B4/8/8/5P1P/6K1 b'),
  scene('crown', 'Гамбит',         'd2','d7','6k1/p2r1p2/8/8/8/8/3Q1P1P/6K1 w'),
  scene('throne','Последний рубеж','e8','e7','4k3/p3Qp2/8/8/8/8/5P1P/6K1 b'),
]);
const distances = {
  ram:   [['c4','4k3/p4p2/8/8/2p5/8/2R2P1P/6K1 w'],['c3','4k3/p4p2/8/8/8/2p5/2R2P1P/6K1 w']],
  fort:  [['d4','4k3/p4p2/8/8/1R1b4/8/5P1P/6K1 w'],['c4','4k3/p4p2/8/8/1Rb5/8/5P1P/6K1 w']],
  feint: [['d5','4k3/pb3p2/8/3R4/8/8/5P1P/6K1 b'],['c6','4k3/pb3p2/2R5/8/8/8/5P1P/6K1 b']],
};
export function demo(id,range='far') {
  const d = DEMOS.find(s=>s.id===id);
  if (!d) return null;
  const pair = distances[id]?.[range==='near'?0:range==='close'?1:-1];
  return pair ? scene(d.id,d.title,d.from,...pair) : d;
}

function checkSetup(chess) {
  // Reject hand-edited positions where the player who just moved left
  // their king in check, or a castling right has no matching rook.
  const previous = opposite(chess.turn());
  // Verify the double advance before chess.js tries the hypothetical capture.
  // A malformed ep target in a hand-edited save must not create a phantom pawn.
  const ep=chess.fen({forceEnpassantSquare:true}).split(' ')[3];
  if(ep!=='-') {
    const pawn=chess.get(ep[0]+(previous==='w'?'4':'5'));
    const origin=ep[0]+(previous==='w'?'2':'7');
    if (pawn?.type!=='p' || pawn.color!==previous || chess.get(ep) || chess.get(origin))
      throw Error('Недопустимое поле для взятия на проходе');
  }
  const king = chess.findPiece({color:previous,type:'k'})[0];
  if (!king || chess.isAttacked(king,chess.turn())) throw Error('Недопустимое положение короля');
  for (const color of ['w','b']) {
    const rank = color==='w' ? '1' : '8';
    const has = (file,t) => {
      const p = chess.get(file+rank);
      return p?.type===t && p.color===color;
    };
    const rights = chess.getCastlingRights(color);
    if ((rights.k && !has('h','r')) || (rights.q && !has('a','r')) ||
        ((rights.k || rights.q) && !has('e','k'))) throw Error('Недопустимые права на рокировку');
  }
}
function state(chess) {
  const check=chess.isCheck();
  const reason = chess.isCheckmate() ? 'mate'
    : chess.isStalemate() ? 'stalemate'
    : chess.isInsufficientMaterial() ? 'material'
    : chess.isThreefoldRepetition() ? 'repetition'
    : chess.isDrawByFiftyMoves() ? 'fifty'
    : check ? 'check' : null;
  return Object.freeze({reason,check,over:!!reason && reason!=='check',
    winner:reason==='mate'?opposite(chess.turn()):null});
}

// The renderer consumes immutable piece snapshots and move records. A pawn
// keeps its original identity through promotion, capture, save and undo.
export class Game {
  #chess; #start; #pieces; #status;
  #stack=[]; #cache=new Map();
  constructor(fen=DEFAULT_POSITION) {
    this.#chess=new Chess(fen);
    checkSetup(this.#chess);
    this.#start=this.#chess.fen({forceEnpassantSquare:true});
    this.#pieces=Object.freeze(this.#chess.board().flat().filter(Boolean)
      .map(({color,type,square})=>Object.freeze({id:color+type+'-'+square,color,type,square})));
  }
  get pieces(){return this.#pieces;}
  get turn(){return this.#chess.turn();}
  get fen(){return this.#chess.fen();}
  get history(){return this.#stack.map(entry=>entry.record);}
  get status(){return this.#status??=state(this.#chess);}
  at(s){return this.#pieces.find(p=>p.square===s)??null;}
  legal(s) {
    if ((s!==undefined && !square(s)) || this.status.over) return [];
    if (!this.#cache.has(s)) {
      const moves=this.#chess.moves({square:s,verbose:true}).map(Object.freeze);
      this.#cache.set(s,moves);
    }
    return this.#cache.get(s).slice();
  }
  play(from,to,promotion) {
    if (!square(from) || !square(to)) return null;
    const move=this.legal(from).find(m=>m.to===to && m.promotion===promotion);
    if (!move) return null;
    const attacker=this.at(from);
    const ep=move.isEnPassant();
    const victim=move.captured?this.at(ep?to[0]+from[1]:to):null;
    if (move.captured && (!victim || victim.color===attacker.color ||
      victim.type!==move.captured || victim.type==='k')) return null;

    let rook=null;
    if (move.isKingsideCastle() || move.isQueensideCastle()) {
      const short=move.isKingsideCastle(),rank=from[1];
      const partner=this.at((short?'h':'a')+rank);
      rook=Object.freeze({id:partner.id,from:partner.square,to:(short?'f':'d')+rank});
    }
    // Only the rules engine decides the result. Movie playback is optional.
    const played=this.#chess.move({from,to,promotion});
    const record=Object.freeze({...played,id:attacker.id,victim,rook,enPassant:ep});
    this.#stack.push({record,pieces:this.#pieces});
    this.#pieces=Object.freeze(this.#pieces.filter(p=>p!==victim).map(p=>{
      if (p===attacker) return Object.freeze({...p,square:to,type:promotion??p.type});
      if (p.id===rook?.id) return Object.freeze({...p,square:rook.to});
      return p;
    }));
    this.#cache.clear(); this.#status=null;
    return record;
  }
  undo() {
    if (!this.#stack.length) return null;
    const {record,pieces}=this.#stack.pop();
    this.#chess.undo();
    this.#pieces=pieces;
    this.#cache.clear(); this.#status=null;
    return record;
  }
  save() {
    return JSON.stringify({version:1,start:this.#start,moves:this.#stack.map(e=>e.record.lan)});
  }
  static restore(serialized) {
    const data=JSON.parse(serialized);
    if (data?.version!==1 || typeof data.start!=='string' || !Array.isArray(data.moves))
      throw Error('Неизвестный формат партии');
    // Replay preserves castling, en passant, repetition counts and all IDs.
    const game=new Game(data.start);
    for (const m of data.moves) {
      if (typeof m!=='string' || !/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(m) ||
          !game.play(m.slice(0,2),m.slice(2,4),m[4])) throw Error('Повреждённый ход в записи партии');
    }
    return game;
  }
  choose() {
    // Fast, deterministic one-ply opponent. No mutation, network or worker.
    const c=this.#chess,them=opposite(this.turn);
    let best=null,high=-Infinity;
    const centre=s=>7-Math.abs(s.charCodeAt(0)-100.5)-Math.abs(Number(s[1])-4.5);
    for (const m of this.legal()) {
      if (m.san.endsWith('#')) return m;
      let score=(value[m.captured]??0)+(m.promotion?value[m.promotion]-value.p:0);
      const cost=value[m.promotion??m.piece];
      if (c.isAttacked(m.to,them)) {
        const defended=c.attackers(m.to,this.turn).some(s=>s!==m.from);
        const least=Math.min(...c.attackers(m.to,them).map(s=>value[c.get(s).type]));
        score-=defended?Math.max(0,cost-least):cost;
      }
      if (m.piece!=='k' && c.isAttacked(m.from,them)) score+=cost*.12;
      if (m.isKingsideCastle() || m.isQueensideCastle()) score+=55;
      if (m.san.endsWith('+')) score+=26;
      score+=(centre(m.to)-centre(m.from))*(m.piece==='k'?-3:5);
      score+=m.piece==='k'?0:centre(m.to)*2;
      if (m.piece==='p') score+=5;
      if (m.piece==='q' && this.#stack.length<8) score-=15;
      if (score>high) {high=score;best=m;}
    }
    return best;
  }
}
