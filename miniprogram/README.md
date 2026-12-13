# 「天门用工监测」微信小程序接入与联调指南

本目录是**天门市企业用工时序监测平台**配套官方微信小程序（名称：**天门用工监测**）**100% 纯原生工程源码**（已彻底移除旧 `<web-view>` 与免登票据逻辑），视觉完全对齐 Web 端「明快政务皇家蓝 + 亮琥珀金」设计体系。

---

## 一、纯原生页面与组件架构

### 1. 认证与安全闭环（`pages/launch`、`pages/login`、`pages/password`）
- **`pages/launch/index`**：皇家蓝无闪烁启动分流页，已有本地会话秒进对应工作台，否则静默核验已绑定微信号免登。
- **`pages/login/index`**：统一政务认证门户，支持企业联络员微信手机号一键登录、账号密码登录与一对一微信 `openid` 绑定；内置隐私保护指引授权弹窗与 `envVersion` 环境隔离（正式版不展示本地联调提示）。
- **`pages/password/index`**：首次登录强制改密（`mustChangePassword` 拦截）与日常主动改密，对接 `POST /api/mp/auth/password`。

### 2. 企业直报端（`pages/enterprise/main/index`）
- 页内三栏 `hidden` 0ms 无闪烁切换：**`直报` | `回执` | `我的`**。
- **本月直报**：SWR 缓存 + 本地防抖草稿自动暂存与恢复；已提交态展示正式「电子报送回执单」只读视图；待填报/退回态提供 9 项 `.gov-cell` 单行数字输入、离职超限显式红字校验与 ±30% 波动提醒、底部吸附汇总提交栏（`GET/POST /api/mp/enterprise/report`）。
- **历月回执**：近 12 期报送记录卡片，点击可展开查看当期各工种缺口、参考月薪与退回说明。
- **我的**：复用政企共用组件 `components/account-panel/index`（改密、退出、二次确认解绑微信）。

### 3. 政务决策与移动调度端（`pages/gov/home/index`、`pages/gov/archive/index`）
- **`pages/gov/home/index`**：全屏动态防截图暗水印（`utils/watermark.js`）+ 底部四栏 0ms 切换：
  - **简报（`components/gov-brief`）**：SWR 本地缓存秒开，展示全市/本镇 8 项核心用工指标、管理员当月催报进度卡、内联高清 SVG 12 个月双轴趋势图、三大重点榜单（缺工红名单 / 流失预警 / 用工增长）、乡镇与“一主两新三支撑”产业原生水平占比条（`GET /api/mp/gov/brief`）。
  - **报告（`components/gov-report`）**：月度/季度/年度只读公文报告阅览版，支持年份与期次切换，呈现红头专报导读、前六章研判与图表，以及第七章数据库审定结论与建议只读展示（`GET /api/mp/gov/report`）。
  - **企业与调度（`components/gov-enterprise`）**：企业名录搜索（防抖/回车/一键清空）+ 乡镇（乡镇管理员自动锁定本辖区）/行业筛选 + 分页卡片列表；管理员顶部提供当月调度进度条、一键复制微信群未报催报名单，以及「待我审核」快捷审批（≥30% 波动琥珀预警、一键审核通过与退回重报闭环，`GET /api/mp/gov/enterprises`、`POST /api/mp/gov/review`）。
  - **我的（`components/account-panel`）**：政务账号信息、改密与微信绑定管理。
- **`pages/gov/archive/index`**：0.1 秒直出原生「企业用工档案」详情页（全屏动态暗水印），展示企业名片、受控查看联络人手机号与一键拨号联系 HR（`revealPhone=1` 写安全审计日志、普通查阅角色自动脱敏保护）、当期用工与三类岗位缺口/薪资水平条、以及纯原生 WXML+CSS 近 12 个月在岗规模与急缺走势（`GET /api/mp/gov/enterprises/detail`）。

> 注：旧 WebView 免登接口 `/api/mp/auth/ticket` 与 `/api/mp/sso` 已在服务端返回 `410 Gone`，不再依赖业务域名配置。

---

## 二、现在立刻在本地联调（无需等 AppID 批下来）

1. 确保本地 Docker 环境已启动（访问 `http://localhost:18080/api/health` 正常）。
2. 打开**微信开发者工具** → 选择「**导入项目**」：
   - **目录**：选择本仓库下的 `miniprogram` 文件夹
   - **AppID**：未拿到正式 AppID 前点选「测试号」即可
3. 在微信开发者工具右上角点击 **「详情」 → 「本地设置」**，勾选：
   - `不校验合法域名、web-view（业务域名）、TLS 版本以及 HTTPS 证书`
4. `miniprogram/config.js` 默认指向 `http://localhost:18080`，直接在模拟器使用测试账号（如企业手机号或 `demo_super` / `demo_gov`）即可完整跑通「启动分流 → 登录/改密 → 企业直报与回执 → 政务简报/报告/移动催报审核 → 原生企业档案一键拨号」全链路。

---

## 三、正式上线配置（拿到备案 HTTPS 域名与小程序 AppID 后）

### 1. 服务器环境变量（`.env` / `.env.production`）
在服务器环境配置文件中填入小程序密钥并重建 `app` 容器：
```env
WX_MP_APP_ID=wx你的正式AppID
WX_MP_APP_SECRET=你的正式AppSecret
```
（PostgreSQL 会自动补充 `auth_users.wx_openid` 与 `wx_bound_at` 字段，也可手动执行 `db/migrations/06_miniprogram_auth.sql`。）

### 2. 微信公众平台后台域名配置
登录 [微信公众平台](https://mp.weixin.qq.com)（小程序后台 → 开发管理 → 开发设置）：
- **服务器域名** → `request 合法域名`：添加 `https://你的备案域名`（因已全面升级为纯原生接口架构，无需配置 `<web-view>` 业务域名）。

### 3. 修改小程序端配置并上传提审
1. 打开 `miniprogram/project.config.json`，将 `"appid"` 改为正式 `wx...` AppID；
2. 打开 `miniprogram/config.js`，将 `API_BASE_URL` 改为 `'https://你的备案域名'`；
3. 在微信开发者工具点击右上角「**上传**」，在微信公众平台提交审核发布。
