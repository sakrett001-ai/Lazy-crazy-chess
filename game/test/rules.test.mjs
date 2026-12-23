import test from 'node:test';
import assert from 'node:assert/strict';
import {Chess} from 'chess.js';
import {Game,DEMOS,demo,PROMOTIONS} from '../src/rules.mjs';

function sequence(g,lan) {
  for (const s of lan.split(' ')) {
    const move=g.play(s.slice(0,2),s.slice(2,4),s[4]);
    assert.equal(move?.lan,s);
  }
}
function roundTrip(g) {
  const copy=Game.restore(g.save());
  for(const s of ['status','turn','fen','pieces','history'])
    assert.deepEqual(copy[s],g[s]);
  return copy;
}
function matches(g,reference) {
  assert.equal(g.fen,reference.fen());
  assert.equal(g.status.over,reference.isGameOver());
  assert.equal(g.status.check,reference.isCheck());
  const board=reference.board().flat().filter(Boolean);
  assert.equal(g.pieces.length,board.length);
  assert.equal(new Set(g.pieces.map(p=>p.id)).size,board.length);
  for(const expected of board) {
    const {id,...piece}=g.at(expected.square);
    assert.ok(id);
    assert.deepEqual(piece,expected);
  }
}

test('Start position, defensive copies and invalid input',()=>{
  const g=new Game();
  assert.equal(g.pieces.length,32);
  assert.equal(g.legal().length,20);
  assert.equal(g.turn,'w');
  assert.equal(g.at('d4'),null);
  assert.equal(g.legal('e9').length,0);
  assert.equal(g.legal('a7').length,0);
  assert.equal(g.status.reason,null);
  const before=g.save();
  assert.equal(g.undo(),null);
  assert.throws(()=>g.at('e2').square='e4');
  g.legal().pop();
  assert.equal(g.legal().length,20);
  for(const args of [['e2','e5'],['g1','g3'],['d7','d5'],['e2','e4','q'],[null,undefined],['x2','d4']])
    assert.equal(g.play(...args),null);
  assert.equal(g.save(),before);
});

test('Check, mate, winner, lock after result and undo after reload',()=>{
  const g=new Game();
  sequence(g,'f2f3 e7e5 g2g4');
  const mate=g.choose();
  assert.equal(mate.lan,'d8h4');
  assert.equal(g.turn,'b');
  const end=g.play(mate.from,mate.to);
  assert.equal(end.san,'Qh4#');
  assert.deepEqual(g.status,{over:true,check:true,winner:'b',reason:'mate'});
  assert.equal(g.choose(),null);
  assert.equal(g.play('a2','a3'),null);
  const restored=roundTrip(g);
  assert.deepEqual(restored.undo(),end);
  assert.equal(restored.fen,end.before);
  assert.equal(restored.status.over,false);
  assert.equal(restored.history.length,3);
});

test('Check requires a legal response and kings cannot be taken',()=>{
  const g=new Game('k3r3/8/8/8/8/8/P7/4K3 w - - 0 1');
  assert.equal(g.status.reason,'check');
  assert.equal(g.status.over,false);
  assert.equal(g.play('a2','a4'),null);
  assert.ok(g.play('e1','f1'));
  assert.throws(()=>new Game('k3r3/8/8/8/8/8/P7/4K3 b - - 0 1'));
});

for (const [reason,fen] of [
  ['stalemate','7k/5K2/6Q1/8/8/8/8/8 b - - 0 1'],
  ['material','7k/8/4B3/8/8/8/6K1/8 b - - 0 1'],
  ['fifty','7k/8/8/8/8/8/6K1/R7 w - - 100 51'],
]) test('Terminal draw by '+reason,()=>{
  const g=new Game(fen);
  assert.deepEqual(g.status,{over:true,check:false,winner:null,reason});
  assert.equal(g.legal().length,0);
  assert.equal(g.choose(),null);
  roundTrip(g);
});

test('Repetition by actual position including side to move, save and resume',()=>{
  const g=new Game();
  const cycle='g1f3 g8f6 f3g1 f6g8';
  sequence(g,cycle);
  assert.equal(g.status.over,false);
  const resumed=roundTrip(g);
  sequence(resumed,cycle);
  assert.equal(resumed.status.reason,'repetition');
  assert.equal(resumed.play('e2','e4'),null);
  const copy=roundTrip(resumed);
  copy.undo();
  assert.equal(copy.status.over,false);
  assert.ok(copy.play('f6','d5'));
  assert.equal(copy.status.reason,null);
});

for(const color of ['w','b']) {
  const white=color==='w',rank=white?'1':'8';
  for (const [dest,start,end] of [['g','h','f'],['c','a','d']]) {
    test('Castling '+color+' '+dest+' moves both identities and restores rights',()=>{
      const g=new Game('r3k2r/8/8/8/8/8/8/R3K2R '+color+' KQkq - 0 1');
      const initial=g.fen,rook=g.at(start+rank),king=g.at('e'+rank);
      const m=g.play(king.square,dest+rank);
      assert.deepEqual(m.rook,{id:rook.id,from:start+rank,to:end+rank});
      assert.equal(g.at(dest+rank).id,king.id);
      assert.equal(g.at(end+rank).id,rook.id);
      assert.equal(g.at(start+rank),null);
      const c=roundTrip(g);
      c.undo();
      assert.equal(c.fen,initial);
      assert.deepEqual(c.at(start+rank),rook);
    });
  }
  test('En passant '+color+' removes the actual adjacent pawn',()=>{
    const g=new Game();
    sequence(g,white?'e2e4 a7a6 e4e5 d7d5':'a2a3 e7e5 a3a4 e5e4 d2d4');
    const src=white?'e5':'e4',dest=white?'d6':'d3';
    const victim=g.at('d'+src[1]);
    const c=roundTrip(g),m=c.play(src,dest);
    assert.equal(m.enPassant,true);
    assert.deepEqual(m.victim,victim);
    assert.equal(c.at(victim.square),null);
    assert.equal(c.at(dest).id,m.id);
    c.undo();
    assert.equal(c.fen,g.fen);
    assert.deepEqual(c.at(victim.square),victim);
  });
  for (const capture of [false,true]) for(const type of PROMOTIONS) {
    test('Promotion '+color+' '+type+(capture?' by capture':' without capture'),()=>{
      const g=new Game(white?'r3k3/1P6/8/8/8/8/8/4K3 w - - 0 1':'4k3/8/8/8/8/8/1p6/R3K3 b - - 0 1');
      const from=white?'b7':'b2',to=(capture?'a':'b')+(white?'8':'1');
      const pawn=g.at(from),victim=g.at(to),before=g.fen;
      assert.equal(g.legal(from).filter(m=>m.to===to).length,4);
      assert.equal(g.play(from,to),null);
      for(const bad of ['k','p',null])assert.equal(g.play(from,to,bad),null);
      assert.equal(g.fen,before);
      const record=g.play(from,to,type);
      assert.equal(record.piece,'p');
      assert.equal(record.promotion,type);
      assert.deepEqual(record.victim,victim);
      assert.deepEqual(g.at(to),{...pawn,type,square:to});
      const c=roundTrip(g);
      c.undo();
      assert.equal(c.fen,before);
      assert.deepEqual(c.at(from),pawn);
      assert.deepEqual(c.at(to),victim);
    });
  }
}

test('Castling through check and missing rook are rejected',()=>{
  const g=new Game('k4r2/8/8/8/8/8/8/4K2R w K - 0 1');
  assert.equal(g.play('e1','g1'),null);
  assert.throws(()=>new Game('k7/8/8/8/8/8/8/4K3 w K - 0 1'));
});

test('Saved games reject illegal moves, invented pieces and malformed data',()=>{
  const save=JSON.parse(new Game().save());
  for (const patch of [{version:0},{moves:'d2d4'},{moves:['e2e4','e7e4']},{moves:['e2e4b']},{start:'none'}])
    assert.throws(()=>Game.restore(JSON.stringify({...save,...patch})));
  assert.throws(()=>Game.restore('bad json'));
});

const cast={breach:'wrbr',ram:'wrbp',fort:'wrbb',feint:'bbwr',lance:'wpbp',ride:'bnwb',crown:'wqbr',throne:'bkwq'};
for (const {id} of DEMOS) {
  for (const range of ['ram','fort','feint'].includes(id)?['far','near','close']:['far']) {
    test('Standard rules in staged duel '+id+' '+range,()=>{
      const {fen,from,to}=demo(id,range),g=new Game(fen);
      const start=g.pieces,a=g.at(from),b=g.at(to);
      assert.equal(a.color+a.type+b.color+b.type,cast[id]);
      assert.equal(a.color,g.turn);
      const record=g.play(from,to);
      assert.equal(record.victim.id,b.id);
      assert.equal(g.at(to).id,a.id);
      assert.equal(g.at(from),null);
      assert.equal(g.pieces.length,start.length-1);
      const copy=roundTrip(g);
      assert.equal(copy.undo().id,a.id);
      assert.deepEqual(copy.pieces,start);
    });
  }
}

test('All six attacker types, distinct scenes and all promotion options',()=>{
  assert.deepEqual(PROMOTIONS,['q','r','b','n']);
  assert.equal(new Set(DEMOS.map(d=>d.id)).size,8);
  assert.deepEqual(new Set(DEMOS.map(d=>new Game(d.fen).at(d.from).type)),new Set('prnbqk'));
  assert.equal(demo('unknown'),null);
});

test('Opponent leaves history intact. Compare each position to chess.js, then undo all',()=>{
  const g=new Game(),ref=new Chess();
  for(let i=0;i<48 && !g.status.over;i++){
    const before=g.save(),m=g.choose();
    assert.equal(g.save(),before);
    ref.move({from:m.from,to:m.to,promotion:m.promotion});
    assert.equal(g.play(m.from,m.to,m.promotion).after,ref.fen());
    matches(g,ref);
  }
  const restored=roundTrip(g);
  while(restored.history.length) {
    restored.undo();ref.undo();
    matches(restored,ref);
  }
});

test('Reject invalid en passant data without inventing a missing pawn',()=>{
  assert.throws(()=>new Game('4k3/8/8/4P3/8/8/8/4K3 w - d6 0 1'));
  assert.throws(()=>new Game('4k3/8/3r4/3pP3/8/8/8/4K3 w - d6 0 1'));
  assert.throws(()=>new Game('4k3/8/8/8/3p4/8/8/4K3 b - e3 0 1'));
  const g=new Game('4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1');
  const recovered=roundTrip(g);
  assert.equal(recovered.play('e5','d6').victim.square,'d5');
});
