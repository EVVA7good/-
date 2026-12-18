const app = getApp()

const WINDOW = 0.3      // 判定窗口（秒）
const PERFECT = 0.12    // Perfect 判定（秒）
const FIRST_BAR = 2     // 音符从第 2 小节开始，前面留倒数

const T = lane => ({ lane, hold: 0 })
const H = (lane, beats) => ({ lane, hold: beats })
const D = { double: true }

const LEVEL_CFG = {
  '热身': {
    travel: 1.7,
    patterns: [
      [T(0), null, T(1), null],
      [T(0), null, H(1, 2), null],
      [H(0, 2), null, T(1), null],
      [T(1), null, T(0), null]
    ]
  },
  '舒缓': {
    travel: 1.45,
    patterns: [
      [T(0), T(1), T(0), T(1)],
      [T(0), H(1, 2), null, T(0)],
      [H(0, 2), null, T(1), T(0)],
      [T(0), null, T(1), T(0)],
      [T(1), T(0), H(1, 2), null]
    ]
  },
  '活力': {
    travel: 1.25,
    patterns: [
      [T(0), T(1), T(0), T(1)],
      [T(0), T(0), T(1), T(1)],
      [H(0, 2), null, H(1, 2), null],
      [D, null, T(0), T(1)],
      [T(0), T(1), D, null],
      [T(1), T(0), T(1), D]
    ]
  }
}

Page({
  data: {
    levelName: '舒缓',
    bpm: 90,
    combo: 0,
    maxCombo: 0,
    hitCount: 0,
    totalCount: 0,
    remainSec: 180,
    progress: 0,
    vibrate: false,
    ended: false,
    result: null
  },

  onLoad(options) {
    this.duration = Number(options.duration) || 180
    this.bpm = Number(options.bpm) || 90
    this.levelName = options.level || '舒缓'
    this.beatSec = 60 / this.bpm
    this.notes = []
    this.combo = 0
    this.hitCount = 0
    this.perfectCount = 0
    this.buildChart()
    this.setData({
      levelName: this.levelName,
      bpm: this.bpm,
      totalCount: this.notes.length,
      remainSec: this.duration
    })
  },

  onReady() {
    const query = wx.createSelectorQuery()
    query.select('#game')
      .fields({ node: true, size: true })
      .exec(res => {
        const { node, width, height } = res[0]
        const canvas = node
        const dpr = (wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync()).pixelRatio || 2
        canvas.width = width * dpr
        canvas.height = height * dpr
        this.canvas = canvas
        this.ctx = canvas.getContext('2d')
        this.ctx.scale(dpr, dpr)
        this.W = width
        this.H = height
        this.judgeY = height * 0.78
        this.speed = (this.judgeY - 20) / this.travel
        this.laneColors = ['#57d0a4', '#3ea8dc']
        this.startTime = Date.now()
        this.pausedAt = null
        this.holdingId = -1
        this.flash = [0, 0]
        this.floats = []
        this.rings = []
        this.loop()
      })
  },

  onHide() {
    this.pausedAt = Date.now()
  },

  onShow() {
    if (this.pausedAt) {
      this.startTime += Date.now() - this.pausedAt
      this.pausedAt = null
    }
  },

  onUnload() {
    if (this.canvas && this.rafId) {
      this.canvas.cancelAnimationFrame(this.rafId)
    }
  },

  buildChart() {
    const cfg = LEVEL_CFG[this.levelName] || LEVEL_CFG['舒缓']
    const beat = this.beatSec
    const notes = []
    const startBeat = FIRST_BAR * 4
    const end = this.duration - 1.5
    let bar = 0
    let lastEnd = 0
    while ((startBeat + bar * 4) * beat < end) {
      const pat = cfg.patterns[Math.floor(Math.random() * cfg.patterns.length)]
      for (let s = 0; s < 4; s++) {
        const e = pat[s]
        if (!e) continue
        const t = (startBeat + bar * 4 + s) * beat
        if (e.double) {
          notes.push({ lane: 0, type: 'tap', t, len: 0, state: 'idle' })
          notes.push({ lane: 1, type: 'tap', t, len: 0, state: 'idle' })
        } else {
          const len = e.hold * beat
          notes.push({ lane: e.lane, type: e.hold ? 'hold' : 'tap', t, len, state: 'idle' })
          if (t + len > lastEnd) lastEnd = t + len
        }
        if (t > lastEnd) lastEnd = t
      }
      bar++
    }
    this.notes = notes
    this.lastNoteEnd = lastEnd + 1.2
    this.firstNoteTime = startBeat * beat
  },

  gnow() {
    return (Date.now() - this.startTime) / 1000
  },

  loop() {
    this.rafId = this.canvas.requestAnimationFrame(() => this.loop())
    const now = this.gnow()
    this.judgeMisses(now)
    this.draw(now)
    this.updateHud(now)
    if (!this.data.ended && now > this.lastNoteEnd) {
      this.finish()
    }
  },

  judgeMisses(now) {
    for (const n of this.notes) {
      if (n.state === 'idle' && now > n.t + n.len + WINDOW) {
        n.state = 'miss'
        n.missAt = now
        this.pushFloat('Miss', n.lane, '#e0566b')
        this.breakCombo()
      } else if (n.state === 'holding' && now > n.t + n.len) {
        n.state = 'done'
        this.holdingId = -1
        this.pushFloat('完成', n.lane, this.laneColors[n.lane])
        this.countHit()
      }
    }
  },

  pushFloat(text, lane, color) {
    this.floats.push({
      text,
      x: (lane === 0 ? 0.25 : 0.75) * this.W,
      y: this.judgeY - 56,
      born: this.gnow(),
      color
    })
    if (this.floats.length > 12) this.floats.shift()
  },

  draw(now) {
    const ctx = this.ctx
    const W = this.W, H = this.H, judgeY = this.judgeY
    const beat = this.beatSec
    ctx.clearRect(0, 0, W, H)

    ctx.fillStyle = '#12151f'
    ctx.fillRect(0, 0, W, H)

    const mid = W / 2
    ctx.strokeStyle = 'rgba(255,255,255,0.06)'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(mid, 0)
    ctx.lineTo(mid, H)
    ctx.stroke()

    for (let i = 0; i < 2; i++) {
      if (this.flash[i] > 0) {
        ctx.fillStyle = `rgba(87,208,164,${this.flash[i] * 0.18})`
        ctx.fillRect(i === 0 ? 0 : mid, 0, mid, H)
        this.flash[i] = Math.max(0, this.flash[i] - 0.05)
      }
    }

    const beatPhase = (now % beat) / beat
    const pulse = Math.max(0, 1 - beatPhase * 2.5)

    const k0 = Math.floor(now / beat)
    const k1 = Math.ceil((now + this.travel) / beat)
    ctx.strokeStyle = 'rgba(255,255,255,0.05)'
    ctx.lineWidth = 1
    for (let k = k0; k <= k1; k++) {
      const y = judgeY - (k * beat - now) * this.speed
      if (y < -20 || y > H + 20) continue
      ctx.beginPath()
      ctx.moveTo(0, y)
      ctx.lineTo(W, y)
      ctx.stroke()
    }

    if (now < this.firstNoteTime - beat * 0.1) {
      const idx = Math.floor(now / beat) - 4
      if (idx >= 0 && idx < 4) {
        const ph = beatPhase
        const text = ['3', '2', '1', 'GO'][idx]
        ctx.fillStyle = `rgba(232,234,240,${1 - ph * 0.75})`
        ctx.font = `bold ${Math.round(64 + 20 * (1 - ph))}px sans-serif`
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillText(text, W / 2, H * 0.4)
      }
    }

    ctx.strokeStyle = `rgba(87,208,164,${0.6 + 0.4 * pulse})`
    ctx.lineWidth = 3 + 2 * pulse
    ctx.shadowColor = 'rgba(87,208,164,0.8)'
    ctx.shadowBlur = 8 + 16 * pulse
    ctx.beginPath()
    ctx.moveTo(0, judgeY)
    ctx.lineTo(W, judgeY)
    ctx.stroke()
    ctx.shadowBlur = 0

    ctx.fillStyle = 'rgba(255,255,255,0.35)'
    ctx.font = '13px sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'alphabetic'
    ctx.fillText('左脚', mid * 0.5, judgeY + 24)
    ctx.fillText('右脚', mid * 1.5, judgeY + 24)

    const r = 18
    for (const n of this.notes) {
      if (n.state === 'done' || n.state === 'hit') continue
      if (n.state === 'miss') {
        const age = now - (n.missAt || 0)
        if (age > 0.4) continue
        ctx.globalAlpha = 0.5 * (1 - age / 0.4)
        ctx.fillStyle = '#e0566b'
        const my = judgeY - (n.t + n.len - now) * this.speed
        ctx.beginPath()
        ctx.arc((n.lane === 0 ? 0.25 : 0.75) * W, my, r, 0, Math.PI * 2)
        ctx.fill()
        ctx.globalAlpha = 1
        continue
      }
      const headY = judgeY - (n.t - now) * this.speed
      const tailY = judgeY - (n.t + n.len - now) * this.speed
      if (tailY < -40 || headY > H + 40) continue
      const cx = (n.lane === 0 ? 0.25 : 0.75) * W
      const color = this.laneColors[n.lane]
      if (n.type === 'hold') {
        const top = Math.max(tailY, -40)
        ctx.fillStyle = color
        ctx.globalAlpha = 0.35
        this.roundRect(cx - r, top, r * 2, Math.max(headY - top, 4), r)
        ctx.fill()
        ctx.globalAlpha = 1
        ctx.fillStyle = color
        this.roundRect(cx - r, headY - r * 2, r * 2, r * 2, r)
        ctx.fill()
        if (n.state === 'holding') {
          ctx.strokeStyle = '#fff'
          ctx.lineWidth = 2 + 2 * pulse
          this.roundRect(cx - r, top, r * 2, Math.max(headY - top, 4), r)
          ctx.stroke()
        }
      } else {
        ctx.fillStyle = color
        ctx.beginPath()
        ctx.arc(cx, headY, r + 2 * pulse * (headY > judgeY - 120 ? 1 : 0), 0, Math.PI * 2)
        ctx.fill()
      }
    }

    for (const ring of this.rings) {
      const age = now - ring.born
      if (age > 0.35) continue
      ctx.strokeStyle = ring.color
      ctx.globalAlpha = 0.6 * (1 - age / 0.35)
      ctx.lineWidth = 3
      ctx.beginPath()
      ctx.arc(ring.x, ring.y, 18 + 60 * (age / 0.35), 0, Math.PI * 2)
      ctx.stroke()
      ctx.globalAlpha = 1
    }
    this.rings = this.rings.filter(rg => now - rg.born <= 0.35)

    for (const f of this.floats) {
      const age = now - f.born
      if (age > 0.7) continue
      ctx.fillStyle = f.color
      ctx.globalAlpha = 1 - age / 0.7
      ctx.font = 'bold 17px sans-serif'
      ctx.textAlign = 'center'
      ctx.fillText(f.text, f.x, f.y - 46 * age)
      ctx.globalAlpha = 1
    }
    this.floats = this.floats.filter(f => now - f.born <= 0.7)
  },

  roundRect(x, y, w, h, r) {
    const ctx = this.ctx
    r = Math.min(r, w / 2, h / 2)
    ctx.beginPath()
    ctx.moveTo(x + r, y)
    ctx.arcTo(x + w, y, x + w, y + h, r)
    ctx.arcTo(x + w, y + h, x, y + h, r)
    ctx.arcTo(x, y + h, x, y, r)
    ctx.arcTo(x, y, x + w, y, r)
    ctx.closePath()
  },

  updateHud(now) {
    const remain = Math.max(0, Math.ceil(this.lastNoteEnd - now))
    const progress = Math.min(1, now / this.lastNoteEnd)
    if (remain !== this.data.remainSec || Math.abs(progress - this.data.progress) > 0.01) {
      this.setData({ remainSec: remain, progress })
    }
  },

  onTouchStart(e) {
    if (this.data.ended || this.pausedAt) return
    const x = e.touches[0].x
    const lane = x < this.W / 2 ? 0 : 1
    const now = this.gnow()
    let best = null
    let bestDist = WINDOW
    for (const n of this.notes) {
      if (n.lane !== lane || n.state !== 'idle') continue
      const dist = Math.abs(n.t - now)
      if (dist < bestDist) {
        best = n
        bestDist = dist
      }
    }
    if (!best) return
    if (best.type === 'tap') {
      best.state = 'hit'
      const grade = bestDist <= PERFECT ? 'Perfect' : 'Good'
      this.pushFloat(grade, lane, bestDist <= PERFECT ? '#ffd76e' : '#57d0a4')
      this.rings.push({
        x: (lane === 0 ? 0.25 : 0.75) * this.W,
        y: this.judgeY,
        born: now,
        color: this.laneColors[lane]
      })
      if (grade === 'Perfect') this.perfectCount++
      this.countHit()
    } else {
      best.state = 'holding'
      this.holdingId = this.notes.indexOf(best)
    }
    this.flash[lane] = 1
    if (this.data.vibrate) {
      wx.vibrateShort({ type: 'light' })
    }
  },

  onTouchEnd() {
    if (this.holdingId < 0) return
    const n = this.notes[this.holdingId]
    const now = this.gnow()
    this.holdingId = -1
    if (n && n.state === 'holding' && now < n.t + n.len - 0.3) {
      n.state = 'miss'
      n.missAt = now
      this.pushFloat('Miss', n.lane, '#e0566b')
      this.breakCombo()
    }
  },

  countHit() {
    this.combo++
    this.hitCount++
    this.setData({
      combo: this.combo,
      hitCount: this.hitCount,
      maxCombo: Math.max(this.data.maxCombo, this.combo)
    })
  },

  breakCombo() {
    if (this.combo > 0) {
      this.combo = 0
      this.setData({ combo: 0 })
    }
  },

  toggleVibrate() {
    this.setData({ vibrate: !this.data.vibrate })
  },

  finish() {
    if (this.rafId) {
      this.canvas.cancelAnimationFrame(this.rafId)
      this.rafId = null
    }
    const total = this.notes.length
    const rate = total ? Math.round((this.hitCount / total) * 100) : 0
    const result = { total, hit: this.hitCount, rate, maxCombo: this.data.maxCombo, perfect: this.perfectCount }
    this.saveStats(result.hit)
    this.setData({ ended: true, result })
  },

  saveStats(actions) {
    const stats = app.globalData.stats
    const d = new Date()
    const p = n => (n < 10 ? '0' + n : '' + n)
    const key = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
    stats.days = stats.days || {}
    const day = stats.days[key] || { games: 0, actions: 0 }
    day.games++
    day.actions += actions
    stats.days[key] = day
    stats.totalGames = (stats.totalGames || 0) + 1
    stats.totalActions = (stats.totalActions || 0) + actions
    app.globalData.stats = stats
    wx.setStorageSync('xd_stats', stats)
  },

  goHome() {
    wx.navigateBack()
  }
})
