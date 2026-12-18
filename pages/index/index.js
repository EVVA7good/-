const app = getApp()

Page({
  data: {
    durations: [1, 3, 5],
    duration: 3,
    levels: [
      { key: 'warm', name: '热身', bpm: 70, desc: '慢速 · 适合第一次' },
      { key: 'easy', name: '舒缓', bpm: 90, desc: '常规节奏' },
      { key: 'active', name: '活力', bpm: 110, desc: '节奏偏快' }
    ],
    levelIndex: 1,
    categories: [
      { name: '下肢循环', enabled: true, desc: '勾脚尖 · 踝泵' },
      { name: '肩颈放松', enabled: false, desc: '敬请期待' },
      { name: '护眼', enabled: false, desc: '敬请期待' },
      { name: '呼吸减压', enabled: false, desc: '敬请期待' },
      { name: '盆底放松', enabled: false, desc: '敬请期待' }
    ]
  },

  onLoad() {
    this.refreshToday()
  },

  onShow() {
    this.refreshToday()
  },

  refreshToday() {
    const stats = app.globalData.stats
    const today = this.formatDate(new Date())
    const d = (stats.days && stats.days[today]) || {}
    this.setData({ todayGames: d.games || 0, todayActions: d.actions || 0 })
  },

  pickDuration(e) {
    this.setData({ duration: Number(e.currentTarget.dataset.v) })
  },

  pickLevel(e) {
    this.setData({ levelIndex: Number(e.currentTarget.dataset.i) })
  },

  startGame() {
    const { duration, levels, levelIndex } = this.data
    const level = levels[levelIndex]
    wx.navigateTo({
      url: `/pages/play/play?duration=${duration * 60}&bpm=${level.bpm}&level=${level.name}`
    })
  },

  formatDate(d) {
    const p = n => (n < 10 ? '0' + n : '' + n)
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
  }
})
