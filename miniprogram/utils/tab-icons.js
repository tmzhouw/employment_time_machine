/**
 * 底部导航线性图标（data URI SVG），政企两端共用，保证视觉一致
 */
const INACTIVE = '#64748B';
const ACTIVE = '#1E3A8A';

function makeTabIcon(svgBody, color) {
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">` +
    svgBody +
    '</svg>';
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

const ICON_PATHS = {
  brief: '<path d="M3 3v18h18"/><path d="M7 15l4-4 3 3 6-7"/>',
  panorama: '<circle cx="12" cy="12" r="9"/><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"/>',
  report: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="13" y2="17"/>',
  dispatch: '<path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2"/><rect x="9" y="3" width="6" height="4" rx="1"/><path d="M9 14l2 2 4-4"/>',
  enterprise: '<rect x="3" y="4" width="18" height="16" rx="2"/><line x1="9" y1="4" x2="9" y2="20"/><line x1="13" y1="9" x2="17" y2="9"/><line x1="13" y1="13" x2="17" y2="13"/>',
  mine: '<circle cx="12" cy="8" r="4"/><path d="M4 20c1.6-3.4 4.6-5 8-5s6.4 1.6 8 5"/>',
  fill: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  receipt: '<path d="M6 2h12v20l-3-2-3 2-3-2-3 2z"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="9" y1="12" x2="15" y2="12"/><line x1="9" y1="16" x2="12" y2="16"/>',
};

function buildTabs(defs) {
  return defs.map((d) => ({
    key: d.key,
    label: d.label,
    icon: makeTabIcon(ICON_PATHS[d.icon] || ICON_PATHS.brief, INACTIVE),
    activeIcon: makeTabIcon(ICON_PATHS[d.icon] || ICON_PATHS.brief, ACTIVE),
  }));
}

/**
 * 政务端底部导航预设（低频「账号与安全」移至顶部胶囊，底栏聚焦核心高频业务）：
 * - 领导/查阅角色：3 栏 4 字全称（总体概况 | 全景分析 | 分析报告）
 * - 管理员/专干角色：4 栏（概况 | 全景 | 报告 | 调度）
 */
function buildGovTabs(canAccessAdmin) {
  if (canAccessAdmin) {
    return buildTabs([
      { key: 'brief', label: '概况', icon: 'brief' },
      { key: 'panorama', label: '全景', icon: 'panorama' },
      { key: 'report', label: '报告', icon: 'report' },
      { key: 'dispatch', label: '调度', icon: 'dispatch' },
    ]);
  }
  return buildTabs([
    { key: 'brief', label: '总体概况', icon: 'brief' },
    { key: 'panorama', label: '全景分析', icon: 'panorama' },
    { key: 'report', label: '分析报告', icon: 'report' },
  ]);
}

/** 企业端底部导航预设：对称双栏（本月直报 | 历月回执） */
function buildEnterpriseTabs() {
  return buildTabs([
    { key: 'report', label: '本月直报', icon: 'fill' },
    { key: 'history', label: '历月回执', icon: 'receipt' },
  ]);
}

const USER_ICON_WHITE = makeTabIcon(ICON_PATHS.mine, '#FFFFFF');

module.exports = {
  makeTabIcon,
  ICON_PATHS,
  USER_ICON_WHITE,
  buildTabs,
  buildGovTabs,
  buildEnterpriseTabs,
};
