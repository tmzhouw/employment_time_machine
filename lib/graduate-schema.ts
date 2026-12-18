/**
 * 2026届高校毕业生电话回访与就业去向登记 — 官方字典、话术脚本、类型定义与实时统计引擎
 * 严格对齐：
 * 1) 就业局《2026年高校毕业生》Excel 导入模板（8个黄色必填/条件必填列 + 6个隐藏代码表）
 * 2) 就业局两页电话回访官方话术
 * 3) 业务口径：031-应征入伍、032-升学、033-出国 均计入「已就业」，且不强填 Q 列求职成功日期
 */

export type CallStatus = 'PENDING' | 'RETRY' | 'COMPLETED' | 'UNREACHABLE';

export type CallOutcome =
  | ''
  | 'CONNECTED_SELF'
  | 'CONNECTED_FAMILY'
  | 'NO_ANSWER'
  | 'BUSY'
  | 'POWER_OFF'
  | 'WRONG_NUMBER'
  | 'REFUSED';

export type WillingnessScope = '' | 'TIANMEN' | 'HUBEI_OTHER' | 'OUTSIDE_HUBEI' | 'FLEXIBLE';

export interface DestinationOption {
  code: string; // e.g. '014-非国有企业'
  shortLabel: string;
  group: 'EMPLOYED_WORK' | 'EMPLOYED_SPECIAL' | 'UNEMPLOYED' | 'UNREACHABLE';
  countsAsEmployed: boolean;
  requiresSuccessDate: boolean; // 仅 011-023 必填 Q 列求职成功日期
  common?: boolean;
  hint?: string;
}

export const EMPLOYMENT_DESTINATIONS: DestinationOption[] = [
  // 已就业 · 常规就业 (011-023) — 需必填 Q 列求职成功日期
  {
    code: '014-非国有企业',
    shortLabel: '民营/私营企业上班',
    group: 'EMPLOYED_WORK',
    countsAsEmployed: true,
    requiresSuccessDate: true,
    common: true,
    hint: '各类民营企业、外企、合资企业等',
  },
  {
    code: '013-国有企业',
    shortLabel: '国有企业上班',
    group: 'EMPLOYED_WORK',
    countsAsEmployed: true,
    requiresSuccessDate: true,
    common: true,
    hint: '央企、省市属国企、国有控股企业',
  },
  {
    code: '017-灵活就业',
    shortLabel: '灵活就业',
    group: 'EMPLOYED_WORK',
    countsAsEmployed: true,
    requiresSuccessDate: true,
    common: true,
    hint: '自由职业、兼职、网约配送/主播等',
  },
  {
    code: '019-自主创业',
    shortLabel: '自主创业',
    group: 'EMPLOYED_WORK',
    countsAsEmployed: true,
    requiresSuccessDate: true,
    common: true,
    hint: '创办公司/工作室/电商创业',
  },
  {
    code: '016-个体经营',
    shortLabel: '个体经营',
    group: 'EMPLOYED_WORK',
    countsAsEmployed: true,
    requiresSuccessDate: true,
    common: true,
    hint: '开店、个体工商户经营',
  },
  {
    code: '012-事业单位',
    shortLabel: '事业单位',
    group: 'EMPLOYED_WORK',
    countsAsEmployed: true,
    requiresSuccessDate: true,
    common: true,
    hint: '公办学校、公立医院、事业单位等',
  },
  {
    code: '011-党政机关',
    shortLabel: '党政机关（公务员）',
    group: 'EMPLOYED_WORK',
    countsAsEmployed: true,
    requiresSuccessDate: true,
    common: true,
    hint: '公务员、参照公务员法管理机关',
  },
  {
    code: '021-基层项目',
    shortLabel: '基层项目',
    group: 'EMPLOYED_WORK',
    countsAsEmployed: true,
    requiresSuccessDate: true,
    hint: '三支一扶、西部计划、特岗教师等',
  },
  {
    code: '020-社区岗位',
    shortLabel: '社区岗位',
    group: 'EMPLOYED_WORK',
    countsAsEmployed: true,
    requiresSuccessDate: true,
  },
  {
    code: '022-科研助理',
    shortLabel: '科研助理',
    group: 'EMPLOYED_WORK',
    countsAsEmployed: true,
    requiresSuccessDate: true,
  },
  {
    code: '018-公益性岗位安置',
    shortLabel: '公益性岗位安置',
    group: 'EMPLOYED_WORK',
    countsAsEmployed: true,
    requiresSuccessDate: true,
  },
  {
    code: '015-部队就业（无军籍）',
    shortLabel: '部队就业（无军籍）',
    group: 'EMPLOYED_WORK',
    countsAsEmployed: true,
    requiresSuccessDate: true,
  },
  {
    code: '023-其他',
    shortLabel: '其他已就业形式',
    group: 'EMPLOYED_WORK',
    countsAsEmployed: true,
    requiresSuccessDate: true,
  },

  // 已就业 · 特殊去向 (031-033) — 算已就业，不强填 Q 列日期
  {
    code: '032-升学',
    shortLabel: '升学（读研/专升本/二学位）',
    group: 'EMPLOYED_SPECIAL',
    countsAsEmployed: true,
    requiresSuccessDate: false,
    common: true,
    hint: '口径说明：升学计入已就业，无需填求职成功日期',
  },
  {
    code: '031-应征入伍',
    shortLabel: '应征入伍',
    group: 'EMPLOYED_SPECIAL',
    countsAsEmployed: true,
    requiresSuccessDate: false,
    common: true,
    hint: '口径说明：应征入伍计入已就业，无需填求职成功日期',
  },
  {
    code: '033-出国',
    shortLabel: '出国（留学/出境就业）',
    group: 'EMPLOYED_SPECIAL',
    countsAsEmployed: true,
    requiresSuccessDate: false,
    common: true,
    hint: '口径说明：出国计入已就业，无需填求职成功日期',
  },

  // 未就业 (041-045)
  {
    code: '043-正在求职',
    shortLabel: '正在找工作',
    group: 'UNEMPLOYED',
    countsAsEmployed: false,
    requiresSuccessDate: false,
    common: true,
    hint: '目前有求职需求，需重点问清本地/外地意愿并推介岗位和培训',
  },
  {
    code: '044-自愿暂时不就业',
    shortLabel: '准备考试 / 暂不就业',
    group: 'UNEMPLOYED',
    countsAsEmployed: false,
    requiresSuccessDate: false,
    common: true,
    hint: '备考公务员、考研、教资、事业编或暂缓就业',
  },
  {
    code: '042-职业培训',
    shortLabel: '正在参加职业培训',
    group: 'UNEMPLOYED',
    countsAsEmployed: false,
    requiresSuccessDate: false,
    common: true,
  },
  {
    code: '041-就业见习',
    shortLabel: '正在参加就业见习',
    group: 'UNEMPLOYED',
    countsAsEmployed: false,
    requiresSuccessDate: false,
    common: true,
  },
  {
    code: '045-其他',
    shortLabel: '其他未就业情况',
    group: 'UNEMPLOYED',
    countsAsEmployed: false,
    requiresSuccessDate: false,
  },

  // 失联 (099)
  {
    code: '099-联系不上',
    shortLabel: '联系不上（空号/拒访/多次未接）',
    group: 'UNREACHABLE',
    countsAsEmployed: false,
    requiresSuccessDate: false,
  },
];

export const DESTINATION_MAP = new Map<string, DestinationOption>(
  EMPLOYMENT_DESTINATIONS.map((d) => [d.code, d])
);

export function getDestinationOption(code: string): DestinationOption | undefined {
  return DESTINATION_MAP.get(code);
}

export function isEmployedDestination(code: string): boolean {
  const opt = DESTINATION_MAP.get(code);
  return Boolean(opt?.countsAsEmployed);
}

export function requiresJobSuccessDate(code: string): boolean {
  const opt = DESTINATION_MAP.get(code);
  return Boolean(opt?.requiresSuccessDate);
}

export function deriveEmploymentStatusFromDestination(code: string): '已就业' | '未就业' | '' {
  const opt = DESTINATION_MAP.get(code);
  if (!opt) return '';
  if (opt.countsAsEmployed) return '已就业';
  if (opt.group === 'UNEMPLOYED') return '未就业';
  return ''; // 099-联系不上 默认留空（导出时可按需选填）
}

/** 原表 F5:F242 内置数据验证的 9 个标准服务内容选项 */
export const SERVICE_CONTENT_OPTIONS = [
  '政策宣介',
  '职业指导',
  '职业介绍',
  '职业培训',
  '创业服务',
  '重点帮扶',
  '就业见习',
  '人事劳动保障代理服务',
  '其他',
] as const;

export type ServiceContentOption = (typeof SERVICE_CONTENT_OPTIONS)[number];

/** 人社要求的核心三项服务（置顶多选：1.政策咨询 2.岗位推荐 3.职业培训服务） */
export const CORE_SERVICE_OPTIONS: ReadonlyArray<{
  code: ServiceContentOption;
  title: string;
  desc: string;
}> = [
  { code: '政策宣介', title: '政策宣介（政策咨询）', desc: '宣讲就业补贴、社保补贴、创业补贴' },
  { code: '职业介绍', title: '职业介绍（岗位推荐）', desc: '推介本地企业岗位或指导外地求职渠道' },
  { code: '职业培训', title: '职业培训（技能培训）', desc: '告知政府免费技能培训政策与报名渠道' },
];

/** 其余 6 项补充服务类别 */
export const EXTRA_SERVICE_OPTIONS: ReadonlyArray<ServiceContentOption> = [
  '职业指导',
  '创业服务',
  '重点帮扶',
  '就业见习',
  '人事劳动保障代理服务',
  '其他',
];

const VALID_SERVICE_SET = new Set<string>(SERVICE_CONTENT_OPTIONS);

/** 将存储字符串或数组解析为标准去重服务列表 */
export function parseServiceContents(
  raw?: string | null,
  metaList?: string[] | null
): ServiceContentOption[] {
  const tokens: string[] = [];
  if (Array.isArray(metaList)) {
    tokens.push(...metaList);
  }
  if (raw) {
    tokens.push(...String(raw).split(/[,，、;；/|]+/));
  }
  const seen = new Set<ServiceContentOption>();
  for (const t of tokens) {
    const clean = String(t || '').trim();
    if (VALID_SERVICE_SET.has(clean)) {
      seen.add(clean as ServiceContentOption);
    }
  }
  // 按人社核心三项优先 + 原表顺序输出
  const ordered: ServiceContentOption[] = [];
  for (const c of CORE_SERVICE_OPTIONS) {
    if (seen.has(c.code)) ordered.push(c.code);
  }
  for (const s of SERVICE_CONTENT_OPTIONS) {
    if (seen.has(s) && !ordered.includes(s)) ordered.push(s);
  }
  return ordered;
}

/** 序列化多选服务（默认以顿号分隔，清晰直观） */
export function serializeServiceContents(
  services: ReadonlyArray<string>,
  delimiter = '、'
): string {
  return parseServiceContents(null, [...services]).join(delimiter);
}

/**
 * 省人社单选严格兼容模式：当导出目标系统 F 列只认 1 个字典值时，按业务含金量提取主服务项，
 * 其余已提供服务可自动附入 S 列备注，确保不丢数据、不报校验错。
 */
const PRIMARY_SERVICE_PRIORITY: ReadonlyArray<ServiceContentOption> = [
  '重点帮扶',
  '职业介绍',
  '职业培训',
  '创业服务',
  '就业见习',
  '职业指导',
  '人事劳动保障代理服务',
  '政策宣介',
  '其他',
];

export function pickPrimaryServiceContent(services: ReadonlyArray<string>): {
  primary: string;
  extras: ServiceContentOption[];
} {
  const valid = parseServiceContents(null, [...services]);
  if (valid.length === 0) return { primary: '', extras: [] };
  let primary: ServiceContentOption = valid[0];
  for (const candidate of PRIMARY_SERVICE_PRIORITY) {
    if (valid.includes(candidate)) {
      primary = candidate;
      break;
    }
  }
  return {
    primary,
    extras: valid.filter((s) => s !== primary),
  };
}

/** 根据学生就业去向与困难生身份，智能生成默认勾选的服务内容列表 */
export function getRecommendedDefaultServices(
  destinationCode: string,
  isDifficulty: boolean
): ServiceContentOption[] {
  const opt = getDestinationOption(destinationCode);
  const list: ServiceContentOption[] = [];

  if (!opt || opt.group === 'UNREACHABLE') {
    return list;
  }

  // 已就业：按要求只需推荐/宣传政策（自主创业顺带勾选创业服务，困难生加重点帮扶）
  if (opt.countsAsEmployed) {
    list.push('政策宣介');
    if (opt.code === '019-自主创业') list.push('创业服务');
    if (isDifficulty) list.push('重点帮扶');
    return parseServiceContents(null, list);
  }

  // 未就业 · 正在求职：按人社要求默认覆盖「政策宣介 + 职业介绍(岗位推荐) + 职业培训」三项核心服务
  if (opt.code === '043-正在求职') {
    list.push('政策宣介', '职业介绍', '职业培训');
    if (isDifficulty) list.push('重点帮扶');
    return parseServiceContents(null, list);
  }

  // 未就业 · 其他细分状态（备考/正在培训/正在见习）
  list.push('政策宣介');
  if (opt.code === '042-职业培训') list.push('职业培训');
  if (opt.code === '041-就业见习') list.push('就业见习');
  if (isDifficulty) list.push('重点帮扶');
  return parseServiceContents(null, list);
}

/** 原表 代码!$G$2:$G$4 推荐结果标准选项 */
export const RECOMMENDATION_RESULT_OPTIONS = [
  '0-已推荐尚未反馈',
  '1-推荐成功',
  '2-推荐失败',
] as const;

/** 电话接通结果选项 */
export const CALL_OUTCOME_OPTIONS: Array<{
  code: CallOutcome;
  label: string;
  shortLabel: string;
  targetStatus: CallStatus;
  hint: string;
}> = [
  {
    code: 'CONNECTED_SELF',
    label: '本人接通',
    shortLabel: '本人接通',
    targetStatus: 'COMPLETED',
    hint: '顺利与毕业生本人通话，展开完整话术登记',
  },
  {
    code: 'CONNECTED_FAMILY',
    label: '家人代接（了解去向）',
    shortLabel: '家人代接',
    targetStatus: 'COMPLETED',
    hint: '父母/亲属接听并能说明学生当前去向',
  },
  {
    code: 'NO_ANSWER',
    label: '无人接听',
    shortLabel: '无人接听',
    targetStatus: 'RETRY',
    hint: '响铃未接，1秒保存并转入「待二次回拨」池',
  },
  {
    code: 'BUSY',
    label: '占线 / 挂断',
    shortLabel: '占线/挂断',
    targetStatus: 'RETRY',
    hint: '对方忙线或暂不方便接听，转入「待二次回拨」池',
  },
  {
    code: 'POWER_OFF',
    label: '关机 / 无法接通',
    shortLabel: '关机/暂不通',
    targetStatus: 'RETRY',
    hint: '暂时无法接通，转入「待二次回拨」池',
  },
  {
    code: 'WRONG_NUMBER',
    label: '空号 / 停机 / 错号',
    shortLabel: '空号/错号',
    targetStatus: 'UNREACHABLE',
    hint: '号码无效，自动回填 E 列「099-联系不上」',
  },
  {
    code: 'REFUSED',
    label: '明确拒访 / 无法核实',
    shortLabel: '拒访/失联',
    targetStatus: 'UNREACHABLE',
    hint: '对方明确拒绝回访或多次仍失联，回填「099-联系不上」',
  },
];

export const CALL_OUTCOME_LABELS: Record<string, string> = Object.fromEntries(
  CALL_OUTCOME_OPTIONS.map((o) => [o.code, o.shortLabel])
);

/** 政策兴趣项（严格对应两页话术里的三项核心政策） */
export const POLICY_INTEREST_OPTIONS = [
  '中小微企业吸纳就业补贴（1000元/人）',
  '灵活就业社保补贴（最高补2/3，最长2年）',
  '一次性创业补贴（5000元，毕业5年内带动2人+）',
] as const;

/** 湖北省内市州与区县（严格提取自原表 行政区划对照表 F..V 列） */
export const HUBEI_CITY_DISTRICTS: Record<string, string[]> = {
  天门市: ['天门市'],
  武汉市: [
    '江岸区', '江汉区', '硚口区', '汉阳区', '武昌区', '青山区', '洪山区',
    '东西湖区', '汉南区', '蔡甸区', '江夏区', '黄陂区', '新洲区',
  ],
  仙桃市: ['仙桃市'],
  潜江市: ['潜江市'],
  荆门市: ['东宝区', '掇刀区', '沙洋县', '钟祥市', '京山市'],
  孝感市: ['孝南区', '孝昌县', '大悟县', '云梦县', '应城市', '安陆市', '汉川市'],
  荆州市: ['沙市区', '荆州区', '公安县', '监利县', '江陵县', '石首市', '洪湖市', '松滋市'],
  宜昌市: [
    '西陵区', '伍家岗区', '点军区', '猇亭区', '夷陵区', '远安县', '兴山县',
    '秭归县', '长阳土家族自治县', '五峰土家族自治县', '宜都市', '当阳市', '枝江市',
  ],
  襄阳市: ['襄城区', '樊城区', '襄州区', '南漳县', '谷城县', '保康县', '老河口市', '枣阳市', '宜城市'],
  黄冈市: ['黄州区', '团风县', '红安县', '罗田县', '英山县', '浠水县', '蕲春县', '黄梅县', '麻城市', '武穴市'],
  黄石市: ['黄石港区', '西塞山区', '下陆区', '铁山区', '阳新县', '大冶市'],
  十堰市: ['茅箭区', '张湾区', '郧阳区', '郧西县', '竹山县', '竹溪县', '房县', '丹江口市'],
  鄂州市: ['梁子湖区', '华容区', '鄂城区'],
  咸宁市: ['咸安区', '嘉鱼县', '通城县', '崇阳县', '通山县', '赤壁市'],
  随州市: ['曾都区', '随县', '广水市'],
  恩施土家族苗族自治州: ['恩施市', '利川市', '建始县', '巴东县', '宣恩县', '咸丰县', '来凤县', '鹤峰县'],
  神农架林区: ['神农架林区'],
};

/** 全国省份与热门城市快捷表（用于 J列 就业城市(省) / K列 就业城市(市)） */
export const CHINA_PROVINCE_CITIES: Record<string, string[]> = {
  湖北省: Object.keys(HUBEI_CITY_DISTRICTS),
  广东省: ['深圳市', '广州市', '东莞市', '佛山市', '珠海市', '惠州市', '中山市', '江门市'],
  浙江省: ['杭州市', '宁波市', '温州市', '嘉兴市', '绍兴市', '金华市', '台州市', '湖州市'],
  江苏省: ['南京市', '苏州市', '无锡市', '常州市', '南通市', '徐州市', '扬州市', '盐城市'],
  上海市: ['上海市'],
  北京市: ['北京市'],
  福建省: ['福州市', '厦门市', '泉州市', '漳州市', '莆田市'],
  湖南省: ['长沙市', '株洲市', '湘潭市', '岳阳市', '衡阳市', '常德市'],
  河南省: ['郑州市', '洛阳市', '南阳市', '新乡市', '信阳市'],
  四川省: ['成都市', '绵阳市', '德阳市', '宜宾市'],
  重庆市: ['重庆市'],
  安徽省: ['合肥市', '芜湖市', '马鞍山市', '滁州市', '阜阳市'],
  江西省: ['南昌市', '九江市', '赣州市', '上饶市'],
  山东省: ['济南市', '青岛市', '烟台市', '潍坊市', '临沂市'],
  陕西省: ['西安市', '咸阳市', '宝鸡市'],
  天津市: ['天津市'],
  河北省: ['石家庄市', '廊坊市', '保定市', '唐山市'],
  山西省: ['太原市', '大同市', '运城市'],
  辽宁省: ['沈阳市', '大连市'],
  吉林省: ['长春市', '吉林市'],
  黑龙江省: ['哈尔滨市', '大庆市'],
  广西壮族自治区: ['南宁市', '柳州市', '桂林市'],
  海南省: ['海口市', '三亚市'],
  云南省: ['昆明市', '曲靖市'],
  贵州省: ['贵阳市', '遵义市'],
  甘肃省: ['兰州市'],
  新疆维吾尔自治区: ['乌鲁木齐市'],
  内蒙古自治区: ['呼和浩特市', '包头市'],
  宁夏回族自治区: ['银川市'],
  青海省: ['西宁市'],
  西藏自治区: ['拉萨市'],
  境外及港澳台: ['香港特别行政区', '澳门特别行政区', '海外'],
};

export const QUICK_EMPLOYMENT_LOCATIONS = [
  { label: '天门本地', province: '湖北省', city: '天门市' },
  { label: '湖北 · 武汉', province: '湖北省', city: '武汉市' },
  { label: '广东 · 深圳', province: '广东省', city: '深圳市' },
  { label: '广东 · 广州', province: '广东省', city: '广州市' },
  { label: '广东 · 东莞', province: '广东省', city: '东莞市' },
  { label: '上海', province: '上海市', city: '上海市' },
  { label: '浙江 · 杭州', province: '浙江省', city: '杭州市' },
  { label: '北京', province: '北京市', city: '北京市' },
  { label: '江苏 · 苏州', province: '江苏省', city: '苏州市' },
  { label: '江苏 · 南京', province: '江苏省', city: '南京市' },
];

export const QUICK_INTENTION_LOCATIONS = [
  { label: '天门本地', city: '天门市', district: '天门市', scope: 'TIANMEN' as WillingnessScope },
  { label: '湖北 · 武汉', city: '武汉市', district: '洪山区', scope: 'HUBEI_OTHER' as WillingnessScope },
  { label: '湖北 · 仙桃', city: '仙桃市', district: '仙桃市', scope: 'HUBEI_OTHER' as WillingnessScope },
  { label: '湖北 · 潜江', city: '潜江市', district: '潜江市', scope: 'HUBEI_OTHER' as WillingnessScope },
  { label: '湖北 · 荆门', city: '荆门市', district: '东宝区', scope: 'HUBEI_OTHER' as WillingnessScope },
  { label: '广东 · 深圳', city: '深圳市', district: '市辖区', scope: 'OUTSIDE_HUBEI' as WillingnessScope },
  { label: '广东 · 广州', city: '广州市', district: '市辖区', scope: 'OUTSIDE_HUBEI' as WillingnessScope },
  { label: '上海市', city: '上海市', district: '市辖区', scope: 'OUTSIDE_HUBEI' as WillingnessScope },
  { label: '浙江 · 杭州', city: '杭州市', district: '市辖区', scope: 'OUTSIDE_HUBEI' as WillingnessScope },
];

export const QUICK_SUCCESS_MONTHS = [
  { label: '2026年1月', value: '2026-01-01' },
  { label: '2026年2月', value: '2026-02-01' },
  { label: '2026年3月', value: '2026-03-01' },
  { label: '2026年4月', value: '2026-04-01' },
  { label: '2026年5月', value: '2026-05-01' },
  { label: '2026年6月', value: '2026-06-01' },
  { label: '2026年7月', value: '2026-07-01' },
  { label: '2026年8月', value: '2026-08-01' },
  { label: '2026年9月', value: '2026-09-01' },
  { label: '2026年10月', value: '2026-10-01' },
  { label: '2026年11月', value: '2026-11-01' },
  { label: '2026年12月', value: '2026-12-01' },
];

/** 就业局两页官方标准话术（完整一字不差内嵌到填报界面） */
export const OFFICIAL_CALL_SCRIPTS = {
  opening: (studentName: string, callerName: string) =>
    `你好，请问是 ${studentName || '×××'} 同学本人吗？我是天门市人社局的 ${callerName || '×××'}，今天给你打电话，是想了解一下您目前的就业情况，给你提供就业服务，耽误你三分钟左右。`,
  verifyStatus:
    '跟你核对几个信息：请问你现在是在上班、在找工作，还是准备考试？',
  verifyEmployed:
    '（如已在上班）请问你现在在哪里上班，是在企业（国企还是民企）、灵活就业还是创业？大概是今年几月份入职的呀？',
  askWillingness:
    '你现在是想在天门本地就业，还是打算在外地发展？',
  policyCore:
    '“如果您在天门，有几项就业政策您可能用得上：到中小微企业就业签 1 年以上合同的，可申请 1000 元/人吸纳就业补贴；灵活就业自己缴社保的，最多补实际缴费的三分之二，最长 2 年；想创业的，毕业 5 年内带动 2 人以上可申请 5000 元一次性创业补贴。”',
  policyOutProvinceTip:
    '（如人在省外补充讲）外省也有这几项政策，您也可以查一下。',
  jobRecommendLocal:
    '（目前在天门求职的）“根据你的专业，我这边挑了几个岗位：××公司的××岗，月薪××元，在天门××园区，联系人××，电话××；另外还有××、××两个，我一会儿加下你微信发给你，你先看看哪个合适。”（如实在没有合适岗位）你可以关注乐业天门、天门直聘网等平台，也可以加我微信我来向你推荐岗位。',
  jobRecommendOutside:
    '（目前在外地求职的）你可以在国家政务服务平台、电子社保卡上做求职登记，免费查岗位；也可以查下你所在地的人社部门求职渠道。',
  trainingIntro:
    '如果你想学一门技能，现在各地人社部门都开办有技能培训，费用政府出。',
  trainingLocal:
    '（目前在天门求职的）我可以给你推荐 XX 培训学校的专业，看你想学哪方面？',
  trainingOutside:
    '（目前在外地求职的）你可以查下你所在地的人社部门的培训渠道和报名方式。',
  closing:
    '谢谢你的配合，有任何就业问题随时打给我，也可以到各地人社服务窗口当面办理求职登记、职业介绍、补贴申领等业务。祝您早日找到合适的工作，再见。',
  closingUnemployed:
    '谢谢你的配合，有任何就业问题随时打给我，也可以到各地人社服务窗口当面办理求职登记、职业介绍、补贴申领等业务。祝您早日找到合适的工作，再见。',
  closingEmployed:
    '谢谢你的配合，祝您工作顺利！后续如果有任何就业创业补贴申领、社保或人事档案方面的问题，随时可以打给我，也可以到各地人社服务窗口办理。再见。',
  closingSpecial:
    '谢谢你的配合，祝您学业有成、前程似锦！后续有任何高校毕业生就业创业政策咨询，随时可以联系我们天门人社部门。再见。',
};

export interface CallHistoryEntry {
  at: string;
  callerName: string;
  outcome: CallOutcome;
  statusAfter: CallStatus;
  summary: string;
}

export interface GraduateFollowupMeta {
  serviceContents?: string[];
  policyExplained?: boolean;
  policyInterests?: string[];
  willingnessScope?: WillingnessScope;
  jobRecommended?: boolean;
  recommendedJobsText?: string;
  trainingRecommended?: boolean;
  trainingIntention?: string;
  wechatAdded?: boolean;
  phoneUpdatedFromTownship?: boolean;
  previousPhone?: string;
  townshipName?: string;
  townshipNote?: string;
  callHistory?: CallHistoryEntry[];
}

export interface GraduateRecord {
  id: number;
  rowIndex: number;
  idCard: string;
  name: string;
  phone: string;
  gender: string;
  birthYear: number | null;
  registrationSource: string;
  difficultyType: string;

  callStatus: CallStatus;
  callAttempts: number;
  lastCallOutcome: CallOutcome;
  lockedBy: string | null;
  lockedUntil: string | null;
  callerName: string;
  calledAt: string | null;

  // 8 Yellow columns
  employmentStatus: string;
  employmentDestination: string;
  serviceContent: string;
  jobIntentionCity: string;
  jobIntentionDistrict: string;
  employmentProvince: string;
  employmentCity: string;
  jobSuccessDate: string;

  // Blue optional columns
  jobIntention: string;
  expectedSalary: string;
  recommendationCount: number | null;
  recommendationResult: string;
  contactInfo: string;
  remarks: string;

  followupMeta: GraduateFollowupMeta;
  createdAt: string;
  updatedAt: string;
}

export function isDifficultyGraduate(difficultyType: string): boolean {
  const s = String(difficultyType || '').trim();
  return Boolean(s && !s.startsWith('00-'));
}

/** 识别空号、缺号、短号或明显占位号（如 13000000000） */
export function isSuspiciousPhone(phone: string): boolean {
  const clean = String(phone || '').replace(/\s+/g, '');
  if (!clean || clean.length < 7) return true;
  if (/^130{8,}$/.test(clean) || /^(\d)\1{6,}$/.test(clean)) return true;
  return false;
}

export function parseIdCardProfile(idCard: string): {
  gender: string;
  birthYear: number | null;
} {
  const clean = String(idCard || '').trim().toUpperCase();
  if (clean.length === 18) {
    const yearNum = Number(clean.slice(6, 10));
    const genderDigit = Number(clean[16]);
    const gender = Number.isFinite(genderDigit)
      ? genderDigit % 2 === 1
        ? '男'
        : '女'
      : '';
    const birthYear = yearNum >= 1960 && yearNum <= 2015 ? yearNum : null;
    return { gender, birthYear };
  }
  return { gender: '', birthYear: null };
}

export function maskIdCard(idCard: string): string {
  const clean = String(idCard || '').trim();
  if (clean.length < 10) return clean;
  return `${clean.slice(0, 6)}********${clean.slice(-4)}`;
}

export function maskPhone(phone: string): string {
  const clean = String(phone || '').trim();
  if (clean.length !== 11) return clean;
  return `${clean.slice(0, 3)}****${clean.slice(-4)}`;
}

export interface CountItem {
  label: string;
  count: number;
  percent: number;
}

export interface CallerStatItem {
  callerName: string;
  totalHandled: number;
  completed: number;
  retry: number;
  unreachable: number;
  employedFound: number;
  todayCount: number;
}

export interface DailyProgressItem {
  date: string;
  total: number;
  completed: number;
  employed: number;
}

export interface GraduateAnalytics {
  totalRoster: number;
  pendingCount: number;
  retryCount: number;
  completedCount: number;
  unreachableCount: number;
  unreachableOrSuspiciousCount: number; // 空号/错号/拒访失联 + 原表疑似无效占位号（供下发乡镇核查）
  hardToReachCount: number; // 上述 + 暂未接通待回拨（全量难联名单）
  dialedCount: number; // retry + completed + unreachable
  settledCount: number; // completed + unreachable (本轮已有终态)
  progressRate: number; // dialed / total
  completionRate: number; // settled / total
  reachRate: number; // completed / dialed

  employedCount: number; // 011-023 + 031-033
  employedWorkCount: number; // 011-023
  employedSpecialCount: number; // 031-033 (入伍/升学/出国)
  unemployedCount: number; // 041-045
  employmentRateAmongReached: number; // employed / completed
  employmentRateOverall: number; // employed / total

  // 困难毕业生专项统计
  difficultyTotal: number;
  difficultyCompleted: number;
  difficultyEmployed: number;
  difficultyUnemployed: number;
  difficultyUnreachable: number;
  difficultyProgressRate: number;
  difficultyEmploymentRate: number;

  // 留天门意愿 & 服务成效
  tianmenEmployedCount: number;
  tianmenIntentionCount: number;
  outProvinceEmployedCount: number;
  policyExplainedCount: number;
  jobRecommendedCount: number;
  trainingInterestedCount: number;
  wechatAddedCount: number;

  // 8 个黄色列回填覆盖情况
  yellowColumnFilledCounts: {
    D: number;
    E: number;
    F: number;
    H: number;
    I: number;
    J: number;
    K: number;
    Q: number;
  };

  destinationBreakdown: CountItem[];
  serviceBreakdown: CountItem[];
  employmentLocationBreakdown: CountItem[];
  intentionCityBreakdown: CountItem[];
  difficultyTypeBreakdown: CountItem[];
  sourceBreakdown: CountItem[];
  genderBreakdown: CountItem[];
  dailyProgress: DailyProgressItem[];
  callerStats: CallerStatItem[];
  lastUpdatedAt: string | null;
}

function pct(part: number, total: number): number {
  if (!total) return 0;
  return Number(((part / total) * 100).toFixed(1));
}

function toBeijingDateStr(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(dt);
}

export function computeGraduateAnalytics(records: GraduateRecord[]): GraduateAnalytics {
  const totalRoster = records.length;
  let pendingCount = 0;
  let retryCount = 0;
  let completedCount = 0;
  let unreachableCount = 0;
  let unreachableOrSuspiciousCount = 0;
  let hardToReachCount = 0;

  let employedCount = 0;
  let employedWorkCount = 0;
  let employedSpecialCount = 0;
  let unemployedCount = 0;

  let difficultyTotal = 0;
  let difficultyCompleted = 0;
  let difficultyEmployed = 0;
  let difficultyUnemployed = 0;
  let difficultyUnreachable = 0;

  let tianmenEmployedCount = 0;
  let tianmenIntentionCount = 0;
  let outProvinceEmployedCount = 0;
  let policyExplainedCount = 0;
  let jobRecommendedCount = 0;
  let trainingInterestedCount = 0;
  let wechatAddedCount = 0;

  const yellowColumnFilledCounts = { D: 0, E: 0, F: 0, H: 0, I: 0, J: 0, K: 0, Q: 0 };

  const destMap = new Map<string, number>();
  const serviceMap = new Map<string, number>();
  const empLocMap = new Map<string, number>();
  const intCityMap = new Map<string, number>();
  const diffTypeMap = new Map<string, number>();
  const sourceMap = new Map<string, number>();
  const genderMap = new Map<string, number>();
  const dailyMap = new Map<string, { total: number; completed: number; employed: number }>();
  const callerMap = new Map<string, CallerStatItem>();

  const todayStr = toBeijingDateStr(new Date().toISOString());
  let lastUpdatedAt: string | null = null;

  for (const r of records) {
    const isDiff = isDifficultyGraduate(r.difficultyType);
    if (isDiff) {
      difficultyTotal++;
      diffTypeMap.set(r.difficultyType, (diffTypeMap.get(r.difficultyType) || 0) + 1);
    }

    if (r.registrationSource) {
      sourceMap.set(r.registrationSource, (sourceMap.get(r.registrationSource) || 0) + 1);
    }
    const gLabel = r.gender || '未知';
    genderMap.set(gLabel, (genderMap.get(gLabel) || 0) + 1);

    if (r.employmentStatus) yellowColumnFilledCounts.D++;
    if (r.employmentDestination) yellowColumnFilledCounts.E++;
    if (r.serviceContent) yellowColumnFilledCounts.F++;
    if (r.jobIntentionCity) yellowColumnFilledCounts.H++;
    if (r.jobIntentionDistrict) yellowColumnFilledCounts.I++;
    if (r.employmentProvince) yellowColumnFilledCounts.J++;
    if (r.employmentCity) yellowColumnFilledCounts.K++;
    if (r.jobSuccessDate) yellowColumnFilledCounts.Q++;

    if (r.callStatus === 'PENDING') pendingCount++;
    else if (r.callStatus === 'RETRY') retryCount++;
    else if (r.callStatus === 'COMPLETED') completedCount++;
    else if (r.callStatus === 'UNREACHABLE') unreachableCount++;

    const suspiciousPhone = r.callStatus !== 'COMPLETED' && isSuspiciousPhone(r.phone);
    if (r.callStatus === 'UNREACHABLE' || suspiciousPhone) {
      unreachableOrSuspiciousCount++;
      hardToReachCount++;
    } else if (r.callStatus === 'RETRY') {
      hardToReachCount++;
    }

    if (r.calledAt && (!lastUpdatedAt || r.calledAt > lastUpdatedAt)) {
      lastUpdatedAt = r.calledAt;
    }

    const destOpt = getDestinationOption(r.employmentDestination);
    if (r.callStatus === 'COMPLETED') {
      if (isDiff) difficultyCompleted++;
      if (r.employmentDestination) {
        destMap.set(r.employmentDestination, (destMap.get(r.employmentDestination) || 0) + 1);
      }
      const deliveredServices = parseServiceContents(
        r.serviceContent,
        r.followupMeta?.serviceContents
      );
      for (const svc of deliveredServices) {
        serviceMap.set(svc, (serviceMap.get(svc) || 0) + 1);
      }
      if (destOpt?.countsAsEmployed || r.employmentStatus === '已就业') {
        employedCount++;
        if (isDiff) difficultyEmployed++;
        if (destOpt?.group === 'EMPLOYED_SPECIAL') employedSpecialCount++;
        else employedWorkCount++;

        const city = (r.employmentCity || '').trim();
        const prov = (r.employmentProvince || '').trim();
        if (city.includes('天门')) {
          tianmenEmployedCount++;
          empLocMap.set('天门本地', (empLocMap.get('天门本地') || 0) + 1);
        } else if (prov.includes('湖北') || city) {
          const label = prov && city && prov !== city ? `${prov}·${city}` : city || prov || '未注明';
          if (prov && !prov.includes('湖北')) outProvinceEmployedCount++;
          empLocMap.set(label, (empLocMap.get(label) || 0) + 1);
        }
      } else {
        unemployedCount++;
        if (isDiff) difficultyUnemployed++;
        const iCity = (r.jobIntentionCity || '').trim();
        if (iCity) {
          if (iCity.includes('天门')) tianmenIntentionCount++;
          intCityMap.set(iCity, (intCityMap.get(iCity) || 0) + 1);
        }
      }

      if (r.followupMeta?.policyExplained || deliveredServices.includes('政策宣介')) {
        policyExplainedCount++;
      }
      if (
        r.followupMeta?.jobRecommended ||
        deliveredServices.includes('职业介绍') ||
        (r.recommendationCount ?? 0) > 0
      ) {
        jobRecommendedCount++;
      }
      if (r.followupMeta?.trainingRecommended && r.followupMeta?.trainingIntention) {
        trainingInterestedCount++;
      }
      if (r.followupMeta?.wechatAdded || (r.contactInfo || '').trim().length > 0) {
        wechatAddedCount++;
      }
    } else if (r.callStatus === 'UNREACHABLE') {
      if (isDiff) difficultyUnreachable++;
      destMap.set('099-联系不上', (destMap.get('099-联系不上') || 0) + 1);
    }

    if (r.calledAt && r.callStatus !== 'PENDING') {
      const day = toBeijingDateStr(r.calledAt);
      if (day) {
        const cur = dailyMap.get(day) || { total: 0, completed: 0, employed: 0 };
        cur.total++;
        if (r.callStatus === 'COMPLETED') {
          cur.completed++;
          if (destOpt?.countsAsEmployed || r.employmentStatus === '已就业') {
            cur.employed++;
          }
        }
        dailyMap.set(day, cur);
      }

      const caller = (r.callerName || '未署名坐席').trim();
      const cs = callerMap.get(caller) || {
        callerName: caller,
        totalHandled: 0,
        completed: 0,
        retry: 0,
        unreachable: 0,
        employedFound: 0,
        todayCount: 0,
      };
      cs.totalHandled++;
      if (r.callStatus === 'COMPLETED') {
        cs.completed++;
        if (destOpt?.countsAsEmployed || r.employmentStatus === '已就业') {
          cs.employedFound++;
        }
      } else if (r.callStatus === 'RETRY') {
        cs.retry++;
      } else if (r.callStatus === 'UNREACHABLE') {
        cs.unreachable++;
      }
      if (day === todayStr) cs.todayCount++;
      callerMap.set(caller, cs);
    }
  }

  const dialedCount = retryCount + completedCount + unreachableCount;
  const settledCount = completedCount + unreachableCount;

  const toCountItems = (map: Map<string, number>, denom: number, limit = 20): CountItem[] =>
    Array.from(map.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, limit)
      .map(([label, count]) => ({ label, count, percent: pct(count, denom) }));

  const dailyProgress: DailyProgressItem[] = Array.from(dailyMap.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .slice(-14)
    .map(([date, v]) => ({ date, ...v }));

  const callerStats: CallerStatItem[] = Array.from(callerMap.values()).sort(
    (a, b) => b.totalHandled - a.totalHandled
  );

  return {
    totalRoster,
    pendingCount,
    retryCount,
    completedCount,
    unreachableCount,
    unreachableOrSuspiciousCount,
    hardToReachCount,
    dialedCount,
    settledCount,
    progressRate: pct(dialedCount, totalRoster),
    completionRate: pct(settledCount, totalRoster),
    reachRate: pct(completedCount, dialedCount),

    employedCount,
    employedWorkCount,
    employedSpecialCount,
    unemployedCount,
    employmentRateAmongReached: pct(employedCount, completedCount),
    employmentRateOverall: pct(employedCount, totalRoster),

    difficultyTotal,
    difficultyCompleted,
    difficultyEmployed,
    difficultyUnemployed,
    difficultyUnreachable,
    difficultyProgressRate: pct(difficultyCompleted + difficultyUnreachable, difficultyTotal),
    difficultyEmploymentRate: pct(difficultyEmployed, difficultyCompleted),

    tianmenEmployedCount,
    tianmenIntentionCount,
    outProvinceEmployedCount,
    policyExplainedCount,
    jobRecommendedCount,
    trainingInterestedCount,
    wechatAddedCount,

    yellowColumnFilledCounts,

    destinationBreakdown: toCountItems(destMap, completedCount + unreachableCount, 24),
    serviceBreakdown: toCountItems(serviceMap, completedCount, 12),
    employmentLocationBreakdown: toCountItems(empLocMap, employedCount, 12),
    intentionCityBreakdown: toCountItems(intCityMap, unemployedCount, 12),
    difficultyTypeBreakdown: toCountItems(diffTypeMap, difficultyTotal, 10),
    sourceBreakdown: toCountItems(sourceMap, totalRoster, 6),
    genderBreakdown: toCountItems(genderMap, totalRoster, 4),
    dailyProgress,
    callerStats,
    lastUpdatedAt,
  };
}
