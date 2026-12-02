const { gameUrl } = require('../../config');

Page({
  data: { url: '', error: '' },

  onLoad() {
    this.openGame();
  },

  openGame() {
    if (!/^https:\/\/[^/?#\s]+/i.test(gameUrl)) {
      this.setData({ url: '', error: '请先配置游戏的 HTTPS 地址。' });
      return;
    }
    this.setData({ url: gameUrl, error: '' });
  },

  onGameError() {
    this.setData({ url: '', error: '牌局加载失败，请重试。' });
  },
});
