// Compact host snapshots so guest phones can draw the same match.
import { RES, RESY } from './sim.js';

const blankHeld = () => ({ left: false, right: false, thrust: false, fire: false, special: false, sp: [false, false, false, false] });

export function packHeld(s) {
  const h = s || blankHeld();
  return {
    left: !!h.left, right: !!h.right, thrust: !!h.thrust, fire: !!h.fire, special: !!h.special,
    sp: [0, 1, 2, 3].map(i => !!(h.sp && h.sp[i])),
  };
}

function packObj(o) {
  if (o.kind === 'boom') return null;
  const b = {
    k: o.kind, x: o.x, y: o.y, px: o.px, py: o.py, rot: o.rot, prot: o.prot, hidden: !!o.hidden,
  };
  if (o.kind === 'rock') b.rockSize = o.rockSize;
  else if (o.kind === 'pest') b.frame = o.frame;
  else if (o.kind === 'torp') b.alienShape = !!o.alienShape;
  else if (o.kind === 'expl') { b.frame = o.frame; b.siz = o.siz; }
  else if (o.kind === 'ship') {
    b.size = o.size; b.cloaked = o.cloaked; b.color = o.color; b.maskOnly = !!o.maskOnly;
    b.shieldsOn = !!o.shieldsOn; b.thrust = !!o.thrust; b.hyperSpace = o.hyperSpace;
    b.materializing = o.materializing; b.num = o.stat.num; b.rotSpeed = o.rotSpeed;
  }
  return b;
}

export function packSnapshot(game, sfx) {
  const loops = {};
  for (const [id, on] of game.loops) loops[id] = !!on;
  return {
    t: 'snap',
    ticks: game.ticks,
    mode: game.mode,
    paused: !!game.paused,
    level: game.level,
    gameFrame: game.gameFrame,
    numPlayers: game.numPlayers,
    tournament: !!game.tournament,
    texts: game.texts.map(tx => ({ t: tx.t, y: tx.y, size: tx.size, color: tx.color })),
    hiList: game.hiList,
    stats: game.stats.map(st => ({
      num: st.num, score: st.score, lives: st.lives, special: st.special,
      color: st.color, lifeAnim: st.lifeAnim.map(a => ({ type: a.type, t: a.t, idx: a.idx })),
      ship: !!st.curShip,
    })),
    objs: game.objs.map(packObj).filter(Boolean),
    sfx: sfx || [],
    loops,
  };
}

export class RemoteGame {
  constructor(A) {
    this.A = A;
    this.objs = [];
    this.stats = [];
    this.texts = [];
    this.mode = 0;
    this.paused = 0;
    this.level = 1;
    this.gameFrame = 0;
    this.numPlayers = 1;
    this.tournament = false;
    this.hiList = null;
    this.ticks = 0;
    this.lastSnapAt = 0;
  }
  rockSheets() {
    const L = Math.max(1, this.level);
    return this.A.getRock((L - 1) % 8, Math.floor((L - 1) / 8));
  }
  isPlaying() { return this.mode === 9 || this.mode === 10 || this.mode === 11; }
  apply(snap) {
    this.ticks = snap.ticks;
    this.mode = snap.mode;
    this.paused = snap.paused ? 1 : 0;
    this.level = snap.level;
    this.gameFrame = snap.gameFrame;
    this.numPlayers = snap.numPlayers;
    this.tournament = !!snap.tournament;
    this.texts = snap.texts || [];
    this.hiList = snap.hiList || null;
    this.stats = (snap.stats || []).map(st => ({
      num: st.num,
      score: st.score,
      lives: st.lives,
      special: st.special,
      color: st.color,
      lifeAnim: st.lifeAnim || [],
      boardX: (st.num === 0 || st.num === 3) ? 16 : RES - 140,
      boardY: (st.num === 0 || st.num === 2) ? 16 : RESY - 52,
      curShip: st.ship ? { rot: 0 } : null,
    }));
    this.objs = (snap.objs || []).map(o => {
      const obj = {
        kind: o.k, x: o.x, y: o.y, px: o.px, py: o.py, rot: o.rot, prot: o.prot,
        hidden: !!o.hidden, rockSize: o.rockSize, frame: o.frame, alienShape: o.alienShape,
        siz: o.siz, size: o.size, cloaked: o.cloaked || 0, color: o.color || [255, 255, 255],
        maskOnly: !!o.maskOnly, shieldsOn: !!o.shieldsOn, thrust: !!o.thrust,
        hyperSpace: o.hyperSpace || 0, materializing: o.materializing || 0,
        rotSpeed: o.rotSpeed || 16, dead: false,
      };
      if (o.k === 'ship') {
        const st = this.stats[o.num] || { num: o.num, color: o.color || [255, 255, 255] };
        obj.stat = st;
        if (st) st.curShip = obj;
      }
      return obj;
    });
    this.lastSnapAt = performance.now();
  }
  localShip(slot) {
    const st = this.stats[slot];
    return st && st.curShip && st.curShip.kind === 'ship' ? st.curShip : null;
  }
}
