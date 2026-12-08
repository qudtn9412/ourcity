// 소리: 외부 파일 없이 WebAudio로 만든 잔잔한 배경음과 효과음
export class Sound {
  constructor(){ this.on = true; this.ctx = null; this.next = 0; this.t = 0; }
  enable(v){ this.on = v; if (!v && this.ctx) this.ctx.suspend(); if (v && this.ctx) this.ctx.resume(); }
  ac(){ if (!this.on) return null; if (!this.ctx) { try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); this.master = this.ctx.createGain(); this.master.gain.value = .25; this.master.connect(this.ctx.destination); } catch (e) { this.on = false; return null; } } if (this.ctx.state === 'suspended') this.ctx.resume(); return this.ctx; }
  tone(f, d = .12, type = 'sine', v = .3, when = 0){ const c = this.ac(); if (!c) return; const o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.value = f; const t = c.currentTime + when; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + .01); g.gain.exponentialRampToValueAtTime(.001, t + d); o.connect(g); g.connect(this.master); o.start(t); o.stop(t + d + .02); }
  click(){ this.tone(880, .05, 'triangle', .12); }
  ok(){ this.tone(660, .08, 'sine', .2); this.tone(990, .1, 'sine', .15, .07); }
  no(){ this.tone(220, .15, 'square', .08); }
  ping(){ this.tone(1320, .12, 'sine', .1); }
  alert(){ this.tone(523, .15, 'triangle', .2); this.tone(784, .2, 'triangle', .18, .14); }
  fanfare(){ [523, 659, 784, 1047].forEach((f, i) => this.tone(f, .35, 'triangle', .18, i * .12)); }
  tick(dt, night, speed){ // 배경음: 몇 초마다 조용한 화음(낮은 장조, 밤은 단조)
    if (!this.on || !this.ctx || this.ctx.state !== 'running') return; this.t += dt; if (this.t < this.next) return;
    this.next = this.t + 5 + Math.random() * 5;
    const base = night > .5 ? [220, 261.6, 329.6] : [261.6, 329.6, 392];
    base.forEach((f, i) => this.tone(f * (Math.random() < .3 ? 2 : 1), 3.5, 'sine', .035, i * .4));
  }
}
