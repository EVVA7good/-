App({
  onLaunch() {
    const stats = wx.getStorageSync('xd_stats') || { days: {}, totalGames: 0, totalActions: 0 }
    this.globalData.stats = stats
  },
  globalData: {
    stats: null
  }
})
