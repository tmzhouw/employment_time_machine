/**
 * 「天门用工监测」微信小程序环境配置
 *
 * 1. 本地联调（微信开发者工具 -> 详情 -> 本地设置 -> 勾选“不校验合法域名、web-view（业务域名）...”）：
 *    保持 API_BASE_URL 为 'http://localhost:18080'
 *
 * 2. 生产上线（已备案域名 + HTTPS）：
 *    将 API_BASE_URL 改为 'https://你的备案域名'（末尾不要带斜杠 /）
 */
module.exports = {
  APP_NAME: '天门用工监测',
  ORG_NAME: '天门市劳动就业管理局',
  PLATFORM_FULL_NAME: '天门市企业用工时序监测平台',
  API_BASE_URL: 'https://data.tmjyj.com',
};
