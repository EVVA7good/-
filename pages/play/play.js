const app = getApp()

const FIRST_BEAT = 4   // 第 4 拍出第一个块；前 4 拍是 3-2-1-GO 倒数

const S = lane => ({ k: 'S', lane })
const B = { k: 'B' }
const L = (lane, n) => ({ k: 'L', lane, n })

const LEVEL_CFG = {
  '热身': {
    ahead: 1.35,
    phrases: [
      [L(0, 2), null, null, S(1), null, null, L(1, 2), null],
      [S(0), null, S(1), null, L(0, 2), null, null, null],
      [B, null, null, L(1, 2), null, null, S(0), null],
      [null, L(1, 3), null, null, null, S(0), null, null]
    ]
  },
  '舒缓': {
    ahead: 1.2,
    phrases: [
      [S(0), S(1), S(0), null, L(1, 2), null, null, S(0)],
      [L(0, 3), null, null, null, S(1), S(0), null, null],
      [B, B, null, null, L(0, 2), null, S(1), null],
      [S(1), null, L(0, 2), null, B, B, B, null],
      [L(1, 2), null, S(0), S(1), null, null, B, B]
    ]
  },
  '活力': {
    ahead: 1.1,
    phrases: [
      [S(0), S(1), S(0), S(1), B, B, null, null],
      [L(1, 2), null, S(0), S(0), B, B, B, B],
      [S(0), B, S(1), B, null, L(0, 2), null, S(1)],
      [B, B, S(0), S(1), B, B, null, L(1, 2)]
    ]
  }
}

const ACTION_TEXT = {
  rest: ['放松', '#7d8494'],
  S0: ['左脚 · 快勾', '#57d0a4'],
  S1: ['右脚 · 快勾', '#3ea8dc'],
  B: ['双脚 · 快勾', '#a78bfa'],
  L0: ['左脚 · 保持勾住', '#57d0a4'],
  L1: ['右脚 · 保持勾住', '#3ea8dc']
}

Page({
  data: {
    levelName: '舒缓',
    bpm: 90,
    actionText: '放松',
    actionColor: '#7d8494',
    doneCount: 0,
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
    this.blocks = []
    this.doneCount = 0
    this.activeKey = 'rest'
    this.buildChart()
    console.log('[play] 谱面', this.levelName, this.bpm, 'BPM，块数', this.blocks.length, '时长', this.lastNoteEnd.toFixed(1) + 's')
    this.setData({
      levelName: this.levelName,
      bpm: this.bpm,
      totalCount: this.blocks.length,
      remainSec: this.duration
    })
  },

  onReady() {
    this.setupCanvas(0)
  },

  setupCanvas(attempt) {
    const query = wx.createSelectorQuery()
    query.select('#game')
      .fields({ node: true, size: true })
      .exec(res => {
        const r = res && res[0]
        if (!r || !r.node || !r.width || !r.height) {
          console.warn('[play] canvas 尺寸无效，重试', attempt, r && r.width, r && r.height)
          if (attempt < 5) {
            setTimeout(() => this.setupCanvas(attempt + 1), 300)
          }
          return
        }
        const { node, width, height } = r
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
        this.lineY = height * 0.72
        const cfg = LEVEL_CFG[this.levelName] || LEVEL_CFG['舒缓']
        this.speed = this.lineY / cfg.ahead
        this.laneFoot = ['左脚', '右脚']
        this.laneColor = ['#57d0a4', '#3ea8dc']
        this.bothColor = '#a78bfa'
        this.startTime = Date.now()
        this.pausedAt = null
        this.flash = [0, 0]
        console.log('[play] canvas ready', width, 'x', height, 'speed', this.speed, 'blocks', this.blocks.length)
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
    const blocks = []
    const counts = { short: 0, long: 0, both: 0 }
    const endT = this.duration - 2
    let beatIdx = FIRST_BEAT
    let longUntil = -1
    let lastEnd = 0
    while (beatIdx * beat < endT) {
      const pat = cfg.phrases[Math.floor(Math.random() * cfg.phrases.length)]
      for (let s = 0; s < 8; s++) {
        const e = pat[s]
        const t = (beatIdx + s) * beat
        if (t < longUntil) continue
        if (!e) continue
        if (e.k === 'L') {
          const len = e.n * beat
          blocks.push({ kind: 'long', lane: e.lane, t, len })
          counts.long++
          longUntil = t + len
        } else {
          const len = Math.min(0.4, beat * 0.55)
          if (e.k === 'B') {
            blocks.push({ kind: 'both', lane: -1, t, len })
            counts.both++
          } else {
            blocks.push({ kind: 'short', lane: e.lane, t, len })
            counts.short++
          }
        }
        lastEnd = Math.max(lastEnd, t + len)
      }
      beatIdx += 8
    }
    this.blocks = blocks
    this.kindCount = counts
    this.lastNoteEnd = lastEnd + 1.2
    this.firstNoteTime = FIRST_BEAT * beat
  },

  gnow() {
    return (Date.now() - this.startTime) / 1000
  },

  loop() {
    if (this.fatal) return
    this.rafId = this.canvas.requestAnimationFrame(() => this.loop())
    try {
      const now = this.gnow()
      this.updateAction(now)
      this.draw(now)
      this.updateHud(now)
      if (!this.data.ended && now > this.lastNoteEnd) {
        this.finish()
      }
    } catch (err) {
      this.fatal = true
      console.error('[play] 渲染循环出错停止:', err)
    }
  },

  blockKey(b) {
    if (b.kind === 'both') return 'B'
    return b.kind[0].toUpperCase() + b.lane
  },

  updateAction(now) {
    let active = null
    let done = 0
    for (const b of this.blocks) {
      if (now >= b.t + b.len) {
        done++
      } else if (now >= b.t && (!active || b.t > active.t)) {
        active = b
      }
    }
    const key = active ? this.blockKey(active) : 'rest'
    if (key !== this.activeKey) {
      this.activeKey = key
      const [text, color] = ACTION_TEXT[key]
      this.setData({ actionText: text, actionColor: color })
      if (active) {
        if (active.kind === 'both') {
          this.flash[0] = 0.7
          this.flash[1] = 0.7
        } else {
          this.flash[active.lane] = 1
        }
        if (this.data.vibrate) {
          wx.vibrateShort({ type: 'light' })
        }
      }
    }
    if (done !== this.doneCount) {
      this.doneCount = done
      this.setData({ doneCount: done })
    }
  },

  blockRect(b, now) {
    const bottomY = this.lineY - (b.t - now) * this.speed
    const h = b.len * this.speed
    return { top: bottomY - h, bottom: bottomY, h }
  },

  draw(now) {
    const ctx = this.ctx
    const W = this.W, H = this.H, laneW = this.laneW
    const beat = this.beatSec
    ctx.clearRect(0, 0, W, H)

    ctx.fillStyle = 'rgba(87,208,164,0.03)'
    ctx.fillRect(0, 0, laneW, H)
    ctx.fillStyle = 'rgba(62,168,220,0.03)'
    ctx.fillRect(laneW, 0, laneW, H)

    for (let l = 0; l < 2; l++) {
      if (this.flash[l] <= 0) continue
      ctx.fillStyle = `rgba(87,208,164,${this.flash[l] * 0.14})`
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
      const idx = Math.floor(now / beat)
      if (idx >= 0 && idx < 4) {
        ctx.fillStyle = `rgba(232,234,240,${1 - beatPhase * 0.75})`
        ctx.font = `bold ${Math.round(56 + 18 * (1 - beatPhase))}px sans-serif`
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillText(['3', '2', '1', 'GO'][idx], W / 2, H * 0.35)
      }
    }

    const gap = 7
    for (const b of this.blocks) {
      const rect = this.blockRect(b, now)
      if (rect.bottom < -10 || rect.top > H + 10) continue
      const fadeStart = b.t + b.len
      const alpha = now > fadeStart ? Math.max(0, 1 - (now - fadeStart) / 0.6) : 1
      if (alpha <= 0) continue
      ctx.globalAlpha = alpha

      if (b.kind === 'both') {
        const grad = ctx.createLinearGradient(gap, 0, W - gap, 0)
        grad.addColorStop(0, this.laneColor[0])
        grad.addColorStop(1, this.laneColor[1])
        ctx.fillStyle = grad
        this.roundRect(gap, Math.max(rect.top, -10), W - gap * 2, rect.h, Math.min(10, rect.h / 2))
        ctx.fill()
      } else {
        const x = b.lane * laneW + gap
        const w = laneW - gap * 2
        ctx.fillStyle = this.laneColor[b.lane]
        this.roundRect(x, Math.max(rect.top, -10), w, rect.h, Math.min(10, rect.h / 2))
        ctx.fill()
      }
      ctx.globalAlpha = 1

      if (now >= b.t && now <= b.t + b.len) {
        const x0 = b.kind === 'both' ? gap : b.lane * laneW + gap
        const w0 = b.kind === 'both' ? W - gap * 2 : laneW - gap * 2
        ctx.fillStyle = 'rgba(255,255,255,0.9)'
        this.roundRect(x0, this.lineY - 4, w0, 8, 4)
        ctx.fill()
      }
    }

    ctx.strokeStyle = `rgba(87,208,164,${0.5 + 0.5 * pulse})`
    ctx.lineWidth = 3 + 2 * pulse
    ctx.shadowColor = 'rgba(87,208,164,0.8)'
    ctx.shadowBlur = 8 + 16 * pulse
    ctx.beginPath()
    ctx.moveTo(0, this.lineY)
    ctx.lineTo(W, this.lineY)
    ctx.stroke()
    ctx.shadowBlur = 0

    ctx.fillStyle = 'rgba(255,255,255,0.3)'
    ctx.font = '13px sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'alphabetic'
    ctx.fillText('左脚', laneW * 0.5, this.lineY + 24)
    ctx.fillText('右脚', laneW * 1.5, this.lineY + 24)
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

  toggleVibrate() {
    this.setData({ vibrate: !this.data.vibrate })
  },

  finish() {
    if (this.rafId) {
      this.canvas.cancelAnimationFrame(this.rafId)
      this.rafId = null
    }
    const total = this.blocks.length
    const secs = Math.round(Math.min(this.lastNoteEnd, this.duration))
    const result = {
      total,
      short: this.kindCount.short,
      long: this.kindCount.long,
      both: this.kindCount.both,
      mins: Math.floor(secs / 60),
      s: secs % 60
    }
    this.saveStats(total)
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
