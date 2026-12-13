/**
 * 自定义沉浸导航栏几何度量工具
 * 精确对齐微信右上角胶囊（••• | ◎）的垂直中线并预留右侧避让宽度
 */

const FALLBACK_METRICS = {
  statusBarHeight: 44,
  navTop: 48,
  navHeight: 32,
  navBottom: 80,
  rightSafePx: 104,
};

function readWindowInfo() {
  try {
    if (typeof wx !== 'undefined' && typeof wx.getWindowInfo === 'function') {
      const info = wx.getWindowInfo();
      if (info && info.screenWidth > 0) return info;
    }
  } catch (e) {
    // fallback below
  }
  try {
    if (typeof wx !== 'undefined' && typeof wx.getSystemInfoSync === 'function') {
      return wx.getSystemInfoSync() || {};
    }
  } catch (e) {
    // ignore
  }
  return {};
}

/**
 * @returns {{ statusBarHeight: number, navTop: number, navHeight: number, navBottom: number, rightSafePx: number }}
 */
function getNavMetrics() {
  try {
    const win = readWindowInfo();
    const statusBarHeight =
      Number.isFinite(Number(win.statusBarHeight)) && Number(win.statusBarHeight) > 0
        ? Math.round(Number(win.statusBarHeight))
        : FALLBACK_METRICS.statusBarHeight;
    const screenWidth =
      Number.isFinite(Number(win.windowWidth)) && Number(win.windowWidth) > 0
        ? Number(win.windowWidth)
        : Number.isFinite(Number(win.screenWidth)) && Number(win.screenWidth) > 0
          ? Number(win.screenWidth)
          : 375;

    let rect = null;
    if (typeof wx !== 'undefined' && typeof wx.getMenuButtonBoundingClientRect === 'function') {
      rect = wx.getMenuButtonBoundingClientRect();
    }

    if (rect && rect.height > 0 && rect.top >= 0 && rect.left > 0) {
      const navTop = Math.round(rect.top);
      const navHeight = Math.round(rect.height);
      const navBottom = Math.round(rect.bottom || rect.top + rect.height);
      const rightSafePx = Math.max(96, Math.round(screenWidth - rect.left + 12));
      return {
        statusBarHeight,
        navTop,
        navHeight,
        navBottom,
        rightSafePx,
      };
    }

    const navTop = statusBarHeight + 4;
    const navHeight = FALLBACK_METRICS.navHeight;
    return {
      statusBarHeight,
      navTop,
      navHeight,
      navBottom: navTop + navHeight,
      rightSafePx: FALLBACK_METRICS.rightSafePx,
    };
  } catch (e) {
    return Object.assign({}, FALLBACK_METRICS);
  }
}

module.exports = {
  getNavMetrics,
};
