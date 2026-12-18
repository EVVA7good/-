const app = getApp()

const FIRST_BEAT = 8   // 前 8 拍留给 3-2-1-GO 倒数

const LEVEL_CFG = {
  '热身': { longChance: 0.25, longBeats: 3, doubleChance: 0 },
  '舒缓': { longChance: 0.2, longBeats: 2, doubleChance: 0 },
  '活力': { longChance: 0.15, longBeats: 2, doubleChance: 0.12 }
}

Page({
  data: {
    levelName: '舒缓',
    bpm: 90,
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
        this.laneW = width / 2
        this.tileH = this.laneW * 0.55
        this.speed = this.tileH / this.beatSec
        this.deadlineY = height * 0.88
        this.laneFoot = ['左脚', '右脚']
        this.laneColor = ['#57d0a4', '#3ea8dc']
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
    const endT = this.duration - 2
    let t = FIRST_BEAT * beat
    let lastLane = Math.random() < 0.5 ? 0 : 1
    let longUntil = -1
    let lastEnd = 0
    while (t < endT) {
      if (t >= longUntil) {
        const lane = Math.random() < 0.75 ? 1 - lastLane : lastLane
        if (Math.random() < cfg.longChance) {
          const len = cfg.longBeats * beat
          notes.push({ lane, long: true, t, len, state: 'idle' })
          longUntil = t + len
          lastLane = lane
          lastEnd = Math.max(lastEnd, t + len)
        } else if (Math.random() < cfg.doubleChance) {
          notes.push({ lane, long: false, t, len: beat, state: 'idle' })
          notes.push({ lane: 1 - lane, long: false, t, len: beat, state: 'idle' })
          lastLane = lane
          lastEnd = Math.max(lastEnd, t + beat)
        } else {
          notes.push({ lane, long: false, t, len: beat, state: 'idle' })
          lastLane = lane
          lastEnd = Math.max(lastEnd, t + beat)
        }
      }
      t += beat
    }
    this.notes = notes
    this.lastNoteEnd = lastEnd + 1.2
    this.firstNoteTime = FIRST_BEAT * beat
  },

  gnow() {
    return (Date.now() - this.startTime) / 1000
  },

  loop() {
    this.rafId = this.canvas.requestAnimationFrame(() => this.loop())
    const now = this.gnow()
    this.judgePass(now)
    this.draw(now)
    this.updateHud(now)
    if (!this.data.ended && now > this.lastNoteEnd) {
      this.finish()
    }
  },

  tileRect(n, now) {
    const bottomY = this.H - (n.t - now) * this.speed
    const h = n.long ? n.len * this.speed : this.tileH
    return { top: bottomY - h, bottom: bottomY, h }
  },

  judgePass(now) {
    for (const n of this.notes) {
      if (n.state === 'idle' && now > n.t + n.len) {
        n.state = 'gone'
      } else if (n.state === 'holding' && now > n.t + n.len) {
        n.state = 'done'
        this.holdingId = -1
        this.pushFloat('完成', n.lane, this.laneColor[n.lane])
      }
    }
  },

  pushFloat(text, lane, color) {
    this.floats.push({
      text,
      x: (lane + 0.5) * this.laneW,
      y: this.deadlineY - 56,
      born: this.gnow(),
      color
    })
    if (this.floats.length > 12) this.floats.shift()
  },

  draw(now) {
    const ctx = this.ctx
    const W = this.W, H = this.H, laneW = this.laneW
    const beat = this.beatSec
    ctx.clearRect(0, 0, W, H)

    ctx.fillStyle = '#12151f'
    ctx.fillRect(0, 0, W, H)

    for (let l = 0; l < 2; l++) {
      if (this.flash[l] <= 0) continue
      ctx.fillStyle = `rgba(87,208,164,${this.flash[l] * 0.16})`
      ctx.fillRect(l * laneW, 0, laneW, H)
      this.flash[l] = Math.max(0, this.flash[l] - 0.05)
    }

    ctx.strokeStyle = 'rgba(255,255,255,0.06)'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(laneW, 0)
    ctx.lineTo(laneW, H)
    ctx.stroke()

    const beatPhase = (now % beat) / beat
    const pulse = Math.max(0, 1 - beatPhase * 2.5)

    if (now < this.firstNoteTime - beat * 0.1) {
      const idx = Math.floor(now / beat) - 4
      if (idx >= 0 && idx < 4) {
        ctx.fillStyle = `rgba(232,234,240,${1 - beatPhase * 0.75})`
        ctx.font = `bold ${Math.round(64 + 20 * (1 - beatPhase))}px sans-serif`
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillText(['3', '2', '1', 'GO'][idx], W / 2, H * 0.4)
      }
    }

    ctx.strokeStyle = `rgba(87,208,164,${0.55 + 0.45 * pulse})`
    ctx.lineWidth = 3 + 2 * pulse
    ctx.shadowColor = 'rgba(87,208,164,0.8)'
    ctx.shadowBlur = 8 + 16 * pulse
    ctx.beginPath()
    ctx.moveTo(0, this.deadlineY)
    ctx.lineTo(W, this.deadlineY)
    ctx.stroke()
    ctx.shadowBlur = 0

    ctx.fillStyle = 'rgba(255,255,255,0.3)'
    ctx.font = '13px sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'alphabetic'
    ctx.fillText('左脚', laneW * 0.5, this.deadlineY + 22)
    ctx.fillText('右脚', laneW * 1.5, this.deadlineY + 22)

    const gap = 6
    for (const n of this.notes) {
      const rect = this.tileRect(n, now)
      if (rect.bottom < -10 || rect.top > H + 10) continue
      const x = n.lane * laneW + gap
      const w = laneW - gap * 2
      const color = this.laneColor[n.lane]

      if (n.state === 'gone') {
        ctx.fillStyle = color
        ctx.globalAlpha = 0.12
        this.roundRect(x, Math.max(rect.top, -10), w, Math.min(rect.h, H + 10), 12)
        ctx.fill()
        ctx.globalAlpha = 1
        continue
      }

      if (n.state === 'idle') {
        ctx.fillStyle = '#e8eaf0'
        this.roundRect(x, Math.max(rect.top, -10), w, Math.min(rect.h, H + 10), 12)
        ctx.fill()
        ctx.fillStyle = color
        this.roundRect(x, rect.bottom - 9, w, 9, 4)
        ctx.fill()
      } else if (n.state === 'hit' || n.state === 'done') {
        ctx.fillStyle = color
        ctx.globalAlpha = 0.3
        this.roundRect(x, Math.max(rect.top, -10), w, Math.min(rect.h, H + 10), 12)
        ctx.fill()
        ctx.globalAlpha = 1
      } else if (n.state === 'holding') {
        ctx.fillStyle = color
        ctx.globalAlpha = 0.35
        this.roundRect(x, Math.max(rect.top, -10), w, Math.min(rect.h, H + 10), 12)
        ctx.fill()
        ctx.globalAlpha = 1
        ctx.strokeStyle = '#fff'
        ctx.lineWidth = 2 + 2 * pulse
        this.roundRect(x, Math.max(rect.top, -10), w, Math.min(rect.h, H + 10), 12)
        ctx.stroke()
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
    const touch = e.touches[0]
    const x = touch.x
    const y = touch.y
    const lane = x < this.laneW ? 0 : 1
    const now = this.gnow()

    let target = null
    for (const n of this.notes) {
      if (n.lane !== lane || n.state !== 'idle') continue
      const rect = this.tileRect(n, now)
      if (y >= rect.top - 24 && y <= rect.bottom + 24) {
        target = n
        break
      }
    }
    if (!target) return

    if (target.long) {
      target.state = 'holding'
      this.holdingId = this.notes.indexOf(target)
      this.countHit()
      this.flash[lane] = 1
    } else {
      target.state = 'hit'
      const rect = this.tileRect(target, now)
      const grade = rect.bottom >= this.H * 0.5 ? 'Perfect' : 'Good'
      this.pushFloat(grade, lane, grade === 'Perfect' ? '#ffd76e' : this.laneColor[lane])
      this.rings.push({ x, y, born: now, color: this.laneColor[lane] })
      if (grade === 'Perfect') this.perfectCount++
      this.countHit()
      this.flash[lane] = 1
    }
    if (this.data.vibrate) {
      wx.vibrateShort({ type: 'light' })
    }
  },

  onTouchEnd() {
    if (this.holdingId < 0) return
    const n = this.notes[this.holdingId]
    this.holdingId = -1
    if (n && n.state === 'holding') {
      n.state = 'hit'
    }
  },

  countHit() {
    this.hitCount++
    this.setData({ hitCount: this.hitCount })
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
    const result = { total, hit: this.hitCount, rate, perfect: this.perfectCount }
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
