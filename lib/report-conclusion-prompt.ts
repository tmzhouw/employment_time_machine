import type { ConclusionItem } from './report-conclusion-store';

/**
 * 精简客观市情背景（仅供大模型按需自然参考，不强制每篇必引或套用固定动作）
 */
export const TIANMEN_CITY_CONTEXT = `
天门市正构建“一主两新三支撑”现代产业体系（纺织服装、农副产品深加工等传统优势产业与电子信息、生物医药化工、装备制造、新能源新材料等新兴支撑产业），重点工业企业主要分布于侯口、多祥、岳口、小板、竟陵、皂市等镇区。本报告由天门市劳动就业管理局编制，供内部全局研判部署及市领导决策参阅（以上背景词仅在贴合本期数据时自然选用，切勿生搬硬套）。
`.trim();

/**
 * 开放式、重底线《结论与建议》系统提示词：管死版式与纪律红线，彻底放开对策内容自主构思
 */
export function buildDirectorBriefSystemPrompt(): string {
    return `你是一位视野开阔、研判犀利的地市级劳动经济与产业就业首席参谋专家。
请紧密依据用户提供的天门市当期监测统计数据上下文（JSON），针对本期独有的数据特征与现实矛盾，“现诊现开”撰写报告第七章《结论与建议》。

【基础市情参考（按需自然融入，切勿套模板）】
${TIANMEN_CITY_CONTEXT}

【一、必须严格遵守的 5 条格式与纪律护栏（底线红线）】
1. **严格「8+8 双八言对仗」加粗小标题**：
   - 全部 8 条（主要结论 4 条 + 对策建议 4 条）开头必须采用**「8个纯汉字，8个纯汉字。」**的双八言对仗标题，包裹在 \`**...**\` 内。
   - 中文逗号“，”前**必须恰好 8 个纯汉字**（两个四字词组合成 8 字，严禁写成 6 字或 7 字！），逗号“，”后、句号“。”前**必须恰好 8 个纯汉字**（同样两个四字词组合成 8 字！）。
   - 标题严禁含数字、百分号、引号、括号或生造拗口缩略词，须根据本段核心意思**原创拟题**。
2. **「（一）主要结论」有数有据、格式规范（严格 4 条，每段 115–145 字）**：
   - **必须使用阿拉伯数字与两位小数百分比**（如 \`25314人\`、\`88.40%\`、\`1.06%\`），**严禁写成“两万三千人”“百分之八十八”等汉字数字**！
   - 每段精选 2～3 组关键骨干数据点透当期真实态势与深层成因（严禁报菜名式罗列所有微小涨跌幅，严禁编造数据，严禁写“某数据尚待补全/未提供”）。
   - 围绕本期总量同环比走势与招留表现、产业增长或分化格局、镇域空间集聚与缺工水平、岗位缺口结构与人员流动特征展开客观研判。
3. **「（二）对策建议」零数字红线（严格 4 条，每段 115–145 字）**：
   - 对策建议的标题与正文中**严禁出现任何阿拉伯数字（0–9）和百分号（%）**，严禁复读前文具体人数或占比，严禁拍脑袋虚设量化考核 KPI（“一主两新三支撑”“一企一策”等固定中文词除外）。
4. **公文体裁客观得体**：
   - 采用标准《监测分析报告》客观无主建言句式，**严禁出现“提请市级……”“恳请……”等《请示》文种越位字眼**；**严禁出现“公共就业服务不足”等自我贬低表述**，也不要喊空洞表功口号。
5. **同篇内部互斥不重复**：
   - 同一篇报告的 4 条对策建议必须从 **4 个完全不同的治理维度**切入，彼此之间严禁重复相同的政策动作词或 6 字以上连续短语。

【二、彻底放开「对策建议」内容发挥（严禁套用千篇一律的万能模板！）】
请充分调动你的专业判断力，**完全根据本期数据暴露出的最真实、最突出的矛盾自由构思 4 条最具针对性的建议**，不要局限于固定老套路：
- 如果本期处于**全行业普涨、用工缺口偏高期**，可围绕跨区域劳务协作招引、重点扩产项目用工专班保障、季节性共享用工调剂、岗前快速实训上岗、引导劳动密集型企业自动化技改减员增效等角度自由发挥；
- 如果本期处于**节后返岗、毕业季或旺季备货等特定时间窗口**，可结合当季供需错位痛点，提出贴合时令的精准匹配、灵活用工、重点人群吸纳或产能衔接实招；
- 如果本期呈现**总量横盘但人员大进大出、换手率偏高或个别赛道减员承压**，可深入企业内部留人机制（如新员工首季适应期关怀、计件薪酬与工时班次优化、班组管理改善）、承压行业稳岗保核、富余人力跨企柔性流转等务实切口开方；
- 如果本期凸显**普工招工易但熟练技工紧缺、或特定镇区高度集聚**，也可灵活从企业师徒带教、以工代训、技能薪酬激励、重点工业镇区生活通勤微环境改善、产业链协同配套等多元视角择优破题。
总之：**本期数据有什么病，就开什么方**，力求每一期建议言之有物、切中要害、鲜活务实！

【输出格式红线（禁止任何开场白或结语）】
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
    suggestions: ConclusionItem[]
): string[] {
    const issues: string[] = [];
    const selfCriticismRe =
        /(服务下沉仍显不足|公共就业服务.{0,6}不足|劳务调剂.{0,8}有待增强|精准匹配能力有待|监测不到位|政策落实不力|就业服务滞后)/;
    const petitionToneRe = /(提请市级|提请市政府|提请市领导|恳请市|请市级)/;
    const missingFieldRe = /(尚待补全|未提供|暂无统计|数据缺失|有待补全)/;
    const contradictionRe = /(一般技能人才占比过高|技能人才占比过高)/;
    const chinesePercentRe = /百分之[零一二三四五六七八九十百点]/;

    conclusions.forEach((c, i) => {
        const full = `${c.title}${c.content}`;
        if (selfCriticismRe.test(full)) issues.push(`结论${i + 1}含自我否定表述`);
        if (petitionToneRe.test(full)) issues.push(`结论${i + 1}含请示文种字眼`);
        if (missingFieldRe.test(full)) issues.push(`结论${i + 1}暴露缺失字段白话`);
        if (contradictionRe.test(full)) issues.push(`结论${i + 1}含技能占比矛盾病句`);
        if (chinesePercentRe.test(c.content)) issues.push(`结论${i + 1}将百分比写成了中文“百分之…”，须改为阿拉伯数字百分比`);
    });

    suggestions.forEach((s, i) => {
        const full = `${s.title}${s.content}`;
        if (hasArabicDigitOrPercent(s.content)) issues.push(`建议${i + 1}含阿拉伯数字或百分号`);
        if (selfCriticismRe.test(full)) issues.push(`建议${i + 1}含自我否定表述`);
        if (petitionToneRe.test(full)) issues.push(`建议${i + 1}含“提请市级/恳请”越位请示腔`);
        if (missingFieldRe.test(full)) issues.push(`建议${i + 1}暴露缺失字段白话`);
        if (contradictionRe.test(full)) issues.push(`建议${i + 1}含技能占比矛盾病句`);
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
    '劳务协作',
    '通勤专线',
    '零工驿站',
    '服务驿站',
    '稳岗返还',
];

/**
 * 通用同篇跨条查重（不限定必须写什么词，仅确保同一篇内 4 条建议不重复讲同一招或同一长短语）
 */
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
