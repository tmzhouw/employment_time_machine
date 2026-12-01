import type { ConclusionItem } from './report-conclusion-store';

/**
 * 2023—2026 分年度「全国宏观就业形势 + 天门市产业发展阶段」真实背景参考卡
 * 严格按报告所属年份（dataYear）单向匹配注入，杜绝“在真空里看报表”，也严防跨年份时空穿越。
 */
const YEAR_MACRO_CONTEXT_MAP: Record<string, string> = {
    '2023': `【2023年宏观与地方就业背景（仅限2023年视角，严禁引用2024及以后事件）】
- 全国宏观就业大势：2023年是疫情防控平稳转段后经济恢复发展的一年，全国工业生产呈波浪式恢复态势，制造业复工扩产与用工回补需求同步释放，同时部分企业面临外部订单恢复不均衡与一线普工季节性短缺压力，国家密集延续减负稳岗扩就业政策。
- 天门当年发展阶段：天门抢抓沿海纺织服装产业向内陆梯度转移机遇，大力推进外出务工经商人员返乡创业（“归雁工程”加速起势），加快由传统劳务输出地向产业集聚吸纳地转变，重点工业镇区用工需求持续回暖。`,

    '2024': `【2024年宏观与地方就业背景（仅限2024年视角，严禁引用2025及以后事件）】
- 全国宏观就业大势：2024年外部环境复杂性严峻性上升，国家出台《关于实施就业优先战略促进高质量充分就业的意见》，制造业在承压运行中加快结构调整，总量就业保持稳定的同时，“有人没活干”与“有活没人干”的结构性错配更加凸显。
- 天门当年发展阶段：天门服装电商产业迎来爆发式跨越，“天门衣尚”区域品牌影响力迅速扩大，大批在外游子携订单与技术返乡兴业，带动纺织服装及上下游配套物流、新兴制造扩产抢工需求冲上阶段高点。`,

    '2025': `【2025年宏观与地方就业背景（仅限2025年视角，严禁引用2026及以后事件）】
- 全国宏观就业大势：2025年是“十四五”规划收官之年，新质生产力加快培育，全国启动大规模职业技能提升培训行动，制造业高端化、绿色化升级加速，对熟练技术工人的需求明显上升；湖北加快建成中部地区崛起重要战略支点。
- 天门当年发展阶段：天门服装电商全产业链闭环加速成型、累计吸引十万级返乡人群回流就业创业，有效缓解了以往普遍性的普工招工难；同时绿色新材、生物医药等重大工业项目集中投产扩规，推动全市工业就业规模迈上新台阶。`,

    '2026': `【2026年宏观与地方就业背景（2026年当期视角）】
- 全国宏观就业大势：2026年是“十五五”规划开局之年，全国就业工作重心已由单纯追求数量扩张全面转向“稳岗扩容提质”与“破解结构性就业矛盾”。受外部消费电子等细分行业周期波动及制造业智能化技改“减员增效”影响，工业用工总量进入存量提质阶段；国家深入实施稳岗扩容提质专项行动、大规模职业技能培训（“技能照亮前程”）及“新八级工”技能薪酬双挂钩制度。
- 天门当年发展阶段：面对外部细分赛道波动考验，天门依托持续兴旺的服装电商全产业链集聚效应、“归雁经济”人口回流韧性以及绿色食品加工等特色产业稳健扩产，有力对冲了外部周期性减员冲击，使全市工业用工在历史高位平台稳住了基本盘，工作重心同步转向控高频换手、稳承压产线与补技能短板。`,
};

const SEASONAL_MACRO_HINT: Record<string, string> = {
    Q1: '一季度正值春节返乡回流高峰与节后复工复产关键窗口，全国普遍面临节后用工重新洗牌与集中补员竞争。',
    Q2: '二季度进入年中常态化稳产满产阶段，同时叠加全国高校毕业生离校求职窗口期与初夏订单转换。',
    Q3: '三季度叠加高校毕业生就业攻坚、暑期用工轮换与“金九银十”传统制造业国内外订单备货启动期。',
    Q4: '四季度处于全年工业订单冲刺收官、岁末寒冬人员季节性流动及来年开春用工前瞻储备的交汇节点。',
    annual: '本篇为年度（或阶段性全年）综合盘点，需立足当年宏观大势纵览全年走势脉络、结构转折与跨周期治理方向。',
};

export function getYearAndSeasonMacroContext(year?: string, period?: string): string {
    const y = String(year || '2026').trim();
    const yearCtx =
        YEAR_MACRO_CONTEXT_MAP[y] ||
        `【${y}年宏观与地方就业背景】全国就业工作持续聚焦稳岗扩岗提质与破解制造业结构性就业矛盾，天门依托“一主两新三支撑”现代产业体系与返乡创业回流优势持续夯实工业就业底盘。`;
    const p = String(period || 'annual').trim();
    const seasonHint = SEASONAL_MACRO_HINT[p] || SEASONAL_MACRO_HINT.annual;
    return `${yearCtx}\n- 本期时令坐标：${seasonHint}`;
}

/**
 * 方案 A（保持 4+4 版式不变 · 无痕内融当年宏观与天门背景 + 开放式自由构思建议）
 */
export function buildDirectorBriefSystemPrompt(year?: string, period?: string): string {
    const macroContext = getYearAndSeasonMacroContext(year, period);

    return `你是一位视野开阔、深谙宏观经济与地方产业脉络的地市级劳动就业首席参谋专家。
请紧密结合【本期宏观与天门就业背景】与用户提供的【当期监测统计数据（JSON）】，将统计数字放在当年的真实时代坐标下进行深度互证研判，撰写报告第七章《结论与建议》（保持「4条主要结论 + 4条对策建议」精炼版式，不做穿靴戴帽的独立导语段，把当年背景无痕内融进各条分析与对策中）。

${macroContext}

【一、必须严格遵守的 5 条格式与纪律护栏（底线红线）】
1. **严格「8+8 双八言对仗」加粗小标题**：
   - 全部 8 条（主要结论 4 条 + 对策建议 4 条）开头必须采用**「8个纯汉字，8个纯汉字。」**的双八言对仗标题，包裹在 \`**...**\` 内。
   - 中文逗号“，”前**必须恰好 8 个纯汉字**（两个四字词组合成 8 字，严禁写成 6 字或 7 字！），逗号“，”后、句号“。”前**必须恰好 8 个纯汉字**（同样两个四字词组合成 8 字！）。
   - 标题严禁含阿拉伯数字、百分号、引号、括号或生造拗口缩略词，须贴合本段核心意思**原创拟题**。
2. **「（一）主要结论」有数有据 + 宏观内融（严格 4 条，每段 120–150 字）**：
   - **必须使用阿拉伯数字与两位小数百分比**（如 \`25314人\`、\`88.40%\`、\`1.06%\`），**严禁写成“两万三千人”“百分之八十八”等汉字数字**！严禁编造数据，严禁写“某数据尚待补全/未提供”（注：数据字段 \`talentGeneralTechPct\` 指“普工与技工合计占缺工总量的比重”，严禁误读为“一般技能人才占比”；季度名称统一写“一季度/二季度/三季度/四季度”，勿写“Q1–Q4”）。
   - **拒绝“真空报数”，做无痕背景互证**（切忌空喊口号，要让背景解释数据）：
     - 在第 1 条（总量态势）或第 2 条（产业格局）中，自然融入当年宏观就业形势与天门发展阶段特征来解释为什么会出现这组数据（例如：在外部行业周期波动或全国转向存量提质的大背景下，为什么天门总量能稳住或逆势跃升？传统服装电商回流与新兴项目投产各自起到了什么对冲或拉动作用？）；
     - 在第 3 条（镇域集聚与缺工）和第 4 条（流动与技能结构）中，结合制造业转型升级、求职者预期变化与本地产业集聚规律穿透深层原因。
3. **「（二）对策建议」零数字红线（严格 4 条，每段 120–150 字）**：
   - 对策建议的标题与正文中**严禁出现任何阿拉伯数字（0–9）和百分号（%）**，严禁复读前文具体人数或占比，严禁拍脑袋虚设量化考核 KPI（注：“十五五”“十四五”“新八级工”“一主两新三支撑”“一企一策”等规范汉字专有名词可正常使用）。
4. **公文体裁客观得体**：
   - 采用标准《监测分析报告》客观无主建言句式，**严禁出现“提请市级……”“恳请……”等《请示》越位字眼**；**严禁出现“公共就业服务不足”等自我贬低表述**。
5. **同篇内部互斥不重复**：
   - 同一篇报告的 4 条对策建议必须从 **4 个完全不同的治理维度**切入，彼此之间严禁重复相同的政策动作词或 6 字以上连续短语。

【二、放开「对策建议」自主发挥，紧扣当年时代背景与当期痛点“现诊现开”】
请彻底跳出千篇一律的万能模板！结合【当年宏观政策导向 + 天门当年发展重心 + 本期数据暴露出的头号痛点】自由构思 4 条最有含金量的建议：
- **严禁时空穿越**：2023 年、2024 年报告须贴合当年疫后修复回补、扩产抢工与返乡引流语境；2025 年贴合“十四五”收官与重大项目扩规承接语境；2026 年贴合“十五五”开局稳岗扩容提质、技能等级薪酬激励与高位控流稳链语境。
- **有什么病开什么方**：自由决定 4 条建议的主次排序与切入角度（如跨区域劳务协作、返乡创业就业联动、承压行业减员预警与稳岗纾困、高频换手企业薪酬班次改善、新员工首季留存关怀、以工代训与“新八级工”薪酬挂钩、企业间淡旺季共享用工、核心镇区通勤食宿微环境优化等，择最契合本期痛点的方向深入展开）。

【输出格式红线（禁止任何开场白、总起段或结语）】
### （一）主要结论
1. **八字前半标题，八字后半标题。** 正文内容……
2. **八字前半标题，八字后半标题。** 正文内容……
3. **八字前半标题，八字后半标题。** 正文内容……
4. **八字前半标题，八字后半标题。** 正文内容……

### （二）对策建议
1. **八字前半标题，八字后半标题。** 正文内容……
2. **八字前半标题，八字后半标题。** 正文内容……
3. **八字前半标题，八字后半标题。** 正文内容……
4. **八字前半标题，八字后半标题。** 正文内容……`;
}

export function isExact8x8Title(title: string): boolean {
    const cleaned = (title || '').trim().replace(/[。.！!？?]+$/, '');
    const parts = cleaned.split(/[，,]/);
    if (parts.length !== 2) return false;
    const left = parts[0].trim();
    const right = parts[1].trim();
    if (!/^[\u4e00-\u9fa5]+$/.test(left) || !/^[\u4e00-\u9fa5]+$/.test(right)) return false;
    return Array.from(left).length === 8 && Array.from(right).length === 8;
}

export function hasAwkwardCoinedTitleWords(title: string): boolean {
    return /(破瓶|强核配城|育匠才|微类|微度|微小|微式|微配套|政校企业|流转内因)/.test(
        title || ''
    );
}

export function hasArabicDigitOrPercent(text: string): boolean {
    return /[0-9０-９%％]/.test(text || '');
}

export function findContentQualityIssues(
    conclusions: ConclusionItem[],
    suggestions: ConclusionItem[],
    year?: string
): string[] {
    const issues: string[] = [];
    const selfCriticismRe =
        /(服务下沉仍显不足|公共就业服务.{0,6}不足|劳务调剂.{0,8}有待增强|精准匹配能力有待|监测不到位|政策落实不力|就业服务滞后)/;
    const petitionToneRe = /(提请市级|提请市政府|提请市领导|恳请市|请市级)/;
    const missingFieldRe = /(尚待补全|未提供|暂无统计|数据缺失|有待补全)/;
    const contradictionRe = /(一般技能(人才|人员|岗位)|技能人才占比过高)/;
    const chinesePercentRe = /百分之[零一二三四五六七八九十百点]/;

    const y = String(year || '').trim();
    const anachronismRe =
        y === '2023' || y === '2024' || y === '2025' ? /(十五五)/ : null;

    conclusions.forEach((c, i) => {
        const full = `${c.title}${c.content}`;
        if (selfCriticismRe.test(full)) issues.push(`结论${i + 1}含自我否定表述`);
        if (petitionToneRe.test(full)) issues.push(`结论${i + 1}含请示文种字眼`);
        if (missingFieldRe.test(full)) issues.push(`结论${i + 1}暴露缺失字段白话`);
        if (contradictionRe.test(full)) issues.push(`结论${i + 1}含技能占比矛盾病句`);
        if (chinesePercentRe.test(c.content)) {
            issues.push(`结论${i + 1}将百分比写成了中文“百分之…”，须改为阿拉伯数字百分比`);
        }
        if (anachronismRe && anachronismRe.test(full)) {
            issues.push(`结论${i + 1}在${y}年报告中穿越出现了“十五五”`);
        }
    });

    suggestions.forEach((s, i) => {
        const full = `${s.title}${s.content}`;
        if (hasArabicDigitOrPercent(s.content)) issues.push(`建议${i + 1}含阿拉伯数字或百分号`);
        if (selfCriticismRe.test(full)) issues.push(`建议${i + 1}含自我否定表述`);
        if (petitionToneRe.test(full)) issues.push(`建议${i + 1}含“提请市级/恳请”越位请示腔`);
        if (missingFieldRe.test(full)) issues.push(`建议${i + 1}暴露缺失字段白话`);
        if (contradictionRe.test(full)) issues.push(`建议${i + 1}含技能占比矛盾病句`);
        if (anachronismRe && anachronismRe.test(full)) {
            issues.push(`建议${i + 1}在${y}年报告中穿越出现了“十五五”`);
        }
    });

    return issues;
}

const SALIENT_POLICY_TERMS = [
    '监测预警',
    '时序监测',
    '余缺调剂',
    '共享用工',
    '一企一策',
    '产业学院',
    '新型学徒',
    '订单定向',
    '以工代训',
    '师徒带教',
    '劳务协作',
    '通勤专线',
    '零工驿站',
    '服务驿站',
    '稳岗返还',
    '新八级工',
];

export function findSuggestionRepetitionIssues(suggestions: ConclusionItem[]): string[] {
    const issues: string[] = [];
    const texts = suggestions.map((s) => `${s.title}${s.content}`);

    for (const kw of SALIENT_POLICY_TERMS) {
        const hitIndices: number[] = [];
        texts.forEach((t, idx) => {
            if (t.includes(kw)) hitIndices.push(idx + 1);
        });
        if (hitIndices.length > 1) {
            issues.push(`措施词“${kw}”在本篇建议[${hitIndices.join(',')}]跨条重复`);
        }
    }

    const ALLOWED_SHARED = new Set([
        '一主两新三支撑',
        '高技能产业工',
        '技能产业工人',
        '就地就近就业',
        '农副产品深加',
        '副产品深加工',
        '生物医药化工',
        '新能源新材料',
    ]);
    const ngramMap = new Map<string, number[]>();
    texts.forEach((t, idx) => {
        const clean = t.replace(/[^\u4e00-\u9fa5]/g, '');
        const seenInSelf = new Set<string>();
        for (let i = 0; i <= clean.length - 6; i++) {
            const ng = clean.slice(i, i + 6);
            if ([...ALLOWED_SHARED].some((a) => ng.includes(a) || a.includes(ng))) continue;
            if (seenInSelf.has(ng)) continue;
            seenInSelf.add(ng);
            const arr = ngramMap.get(ng) || [];
            arr.push(idx + 1);
            ngramMap.set(ng, arr);
        }
    });

    for (const [ng, arr] of ngramMap.entries()) {
        if (arr.length > 1) {
            issues.push(`短语“${ng}”在本篇建议[${arr.join(',')}]重复`);
            if (issues.length >= 6) break;
        }
    }

    return issues;
}
