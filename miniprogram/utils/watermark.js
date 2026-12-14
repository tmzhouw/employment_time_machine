/**
 * 政务防截图溯源极淡暗水印（与 Web 端 SecurityWatermark 保持一致）
 * 用法：<view class="watermark-layer" style="{{watermarkStyle}}"></view>
 */
function pad(n) {
  return String(n).padStart(2, '0');
}

function escapeXml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildWatermarkStyle(username) {
  if (!username) return '';
  const now = new Date();
  const dateStr = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const text = escapeXml(`${username} · ${dateStr}`);
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="360" height="240">' +
    `<text x="28" y="130" fill="#0f172a" fill-opacity="0.018" font-family="system-ui,-apple-system,sans-serif" font-size="11" font-weight="400" transform="rotate(-22 160 120)">${text}</text>` +
    '</svg>';
  return `background-image: url("data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}"); background-repeat: repeat;`;
}

module.exports = { buildWatermarkStyle };
