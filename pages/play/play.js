const app = getApp()

const ACTION_NAME = '勾脚尖'
const TRAVEL = 2.0   // 音符从顶部落到判定线的秒数
const WINDOW = 0.4   // 判定窗口（秒）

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
    this.notes = []
    this.combo = 0
    this.hitCount = 0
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
        this.speed = (this.judgeY - 20) / TRAVEL
        this.laneColors = ['#57d0a4', '#3ea8dc']
        this.startTime = Date.now()
        this.pausedAt = null
        this.holdingId = -1
        this.flash = [0, 0]
        this.lastTs = 0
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
    const beat = 60 / this.bpm
    const notes = []
    let t = 3.5
    let lane = Math.random() < 0.5 ? 0 : 1
    const end = this.duration - 1
    while (t < end) {
      const isHold = Math.random() < 0.6
      const len = isHold ? beat * (1.5 + Math.random()) : 0
      notes.push({
        lane, type: isHold ? 'hold' : 'tap',
        t, len, state: 'idle'
      })
      lane = Math.random() < 0.35 ? 1 - lane : lane
      t += len + beat * (2 + Math.floor(Math.random() * 3))
    }
    this.notes = notes
    this.lastNoteEnd = t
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
    if (!this.data.ended && now > this.lastNoteEnd + 1.5) {
      this.finish()
    }
  },

  judgeMisses(now) {
    for (const n of this.notes) {
      if (n.state === 'idle' && now > n.t + n.len + WINDOW) {
        n.state = 'miss'
        this.breakCombo()
      } else if (n.state === 'holding' && now > n.t + n.len) {
        n.state = 'done'
        this.holdingId = -1
        this.countHit()
      }
    }
  },

  draw(now) {
    const ctx = this.ctx
    const W = this.W, H = this.H, judgeY = this.judgeY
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

    ctx.strokeStyle = 'rgba(87,208,164,0.85)'
    ctx.lineWidth = 3
    ctx.shadowColor = 'rgba(87,208,164,0.8)'
    ctx.shadowBlur = 12
    ctx.beginPath()
    ctx.moveTo(0, judgeY)
    ctx.lineTo(W, judgeY)
    ctx.stroke()
    ctx.shadowBlur = 0

    ctx.fillStyle = 'rgba(255,255,255,0.35)'
    ctx.font = '13px sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText('左脚', mid * 0.5, judgeY + 24)
    ctx.fillText('右脚', mid * 1.5, judgeY + 24)

    const r = 18
    for (const n of this.notes) {
      if (n.state === 'miss' || n.state === 'done') continue
      const headY = judgeY - (n.t - now) * this.speed
      const tailY = judgeY - (n.t + n.len - now) * this.speed
      if (tailY < -40 || headY > H + 40) continue
      const cx = (n.lane === 0 ? 0.25 : 0.75) * W
      const color = this.laneColors[n.lane]
      const dim = n.state === 'hit' ? 0.25 : 1
      ctx.globalAlpha = dim
      if (n.type === 'hold') {
        const top = Math.max(tailY, -40)
        ctx.fillStyle = color
        ctx.globalAlpha = 0.35 * dim
        this.roundRect(cx - r, top, r * 2, Math.max(headY - top, 4), r)
        ctx.fill()
        ctx.globalAlpha = dim
        ctx.fillStyle = color
        this.roundRect(cx - r, headY - r * 2, r * 2, r * 2, r)
        ctx.fill()
        if (n.state === 'holding') {
          ctx.strokeStyle = '#fff'
          ctx.lineWidth = 2
          this.roundRect(cx - r, top, r * 2, Math.max(headY - top, 4), r)
          ctx.stroke()
        }
      } else {
        ctx.fillStyle = color
        ctx.beginPath()
        ctx.arc(cx, headY, r, 0, Math.PI * 2)
        ctx.fill()
      }
      ctx.globalAlpha = 1
    }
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
    const remain = Math.max(0, Math.ceil(this.lastNoteEnd + 1.5 - now))
    const progress = Math.min(1, now / (this.lastNoteEnd + 1.5))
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
    const result = { total, hit: this.hitCount, rate, maxCombo: this.data.maxCombo }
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
