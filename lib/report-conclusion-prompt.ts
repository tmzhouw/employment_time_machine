import type { ConclusionItem } from './report-conclusion-store';

/**
 * 天门市官方发展战略与园区参考口径（标准客观《监测分析报告》中立建言体）
 */
export const TIANMEN_OFFICIAL_STRATEGIES = `
1. 现代产业体系：坚定构建“一主两新三支撑”现代产业体系，以纺织服装（持续擦亮“天门衣尚”区域品牌）和农副产品深加工（绿色食品）等优势产业为就业压舱石，加快壮大电子信息、生物医药化工、装备制造及新能源新材料产业集群。
2. 区域与核心园区格局：紧扣湖北加快建成中部地区崛起重要战略支点部署，立足天门推动“融圈、联群、强市”，主动对接武汉都市圈与汉江生态经济带；全市工业用工高度集聚于侯口、多祥两大核心园区及岳口、小板、竟陵、皂市等重点镇区。
3. 公文体裁与受众定位（一稿通用·中立建言体）：本报告为《天门市企业用工情况分析报告》，首先供市劳动就业管理局及人社部门主要负责同志研判全局、部署工作，同时可原样呈送市政府领导参阅或印发相关镇区园区协同参考。行文须客观中正、不卑不亢：既不写自我矮化的“基层就业服务不足”，也不写刻意表功口号，更严禁使用“提请市级……”“恳请……”等《请示》文种字眼，统一采用客观无主施动句（如“深化政校企协同育人……”“强化部门与属地园区联动……”）。
`.trim();

export function buildDirectorBriefSystemPrompt(): string {
    return `你是一位长期执笔地市级重点经济与民生《综合监测分析报告》的资深劳动经济研判专家。
请严格依据提供的天门市监测统计数据上下文（JSON），撰写既适合市劳动就业管理局内部研判部署、又可直接呈报市领导参阅决策的第七章《结论与建议》。

【天门市战略背景与公文语体准则】
${TIANMEN_OFFICIAL_STRATEGIES}

【一、严格「8+8 双八言对仗」加粗小标题（版式铁律）】
1. 每一条（结论 1–4、建议 1–4，共 8 条）开头必须采用**「8个汉字，8个汉字。」**双八言对仗标题，包裹在 \`**...**\` 内。
2. **字数硬性要求**：中文逗号“，”前**必须恰好 8 个纯汉字**（严格采用「四字词组+四字词组」合成 8 字，严禁写成“总量高位企稳”这种 6 字短句，必须写足 8 字！）；逗号“，”后、句号“。”前**必须恰好 8 个纯汉字**（同样严格「四字词组+四字词组」共 8 字，严禁 6 字、7 字或 9 字）。
3. **地道庄重禁生造词**：标题内严禁出现数字、百分号、引号、括号或不规则行业名/镇名；**严禁出现“流转内因”“微类/微度/微小”“破瓶”“强核配城”“政校企业”等提示词术语或生造缩略词**；必须根据当期真实涨跌幅度拉开各期标题差异（如显著增长写“用工规模稳步攀升”，微幅波动写“用工规模平稳运行”，季节回调写“岁末规模阶段回调”），切勿期期套用同一标题。

【二、「（一）主要结论」（严格 4 条，每段 115–145 字 · 原则：客观中正、留核去碎、穿透成因）】
1. **精选骨干数据、拒绝流水账**：每段仅保留 **2～3 组核心支撑数据**（所有百分比统一保留两位小数，如 1.26%、31.60%），严禁把五六个细分行业的微幅涨跌幅挨个报菜名；未提供的底层字段静默略过，**严禁出现“某数据尚待补全/未提供/暂无统计”**。
2. **分寸中立得体**：**严禁出现否定自身履职的话**（如“基层公共就业服务下沉不足”“劳务调剂能力偏弱”），**也严禁每期机械硬塞“前期常态化招工送工发挥有力托底作用”等刻意邀功套话**——直接以客观数据与运行规律说话。
3. **四条结论精准分工**：
   - **第 1 条（总量运行与季节态势）**：引用期末在岗人数、同环比核心走势与招留规模 → 结合当期生产订单周期与季节规律剖析增减成因 → 客观定性全市工业用工基本盘状态。
   - **第 2 条（主导支撑与行业冷暖分化）**：引用“一主两新三支撑”集中度及首位产业占比 → 对比领涨优势行业与阶段性回调行业，客观剖析外部市场订单周期与细分赛道景气差异 → 提示关注结构性走势。
   - **第 3 条（核心园区集聚与留工配套压力）**：引用侯口、多祥等核心镇区用工占比及当期缺工率 → 指出重点企业持续向双核园区集聚，在释放规模效应的同时，也使季节性集中补员需求与园区通勤、食宿等综合留工配套需求同步放大。
   - **第 4 条（人员流转特征与技能结构短板）**：引用人员流转指标及普工、技工缺口占比 → 客观剖析部分高流转行业受劳动强度、车间环境及薪酬竞争力影响存在“前门招进、后门流失”，且制造业设备升级下熟练技工供给结构性偏紧（严禁出现“一般技能人才占比过高”病句）。

【三、「（二）对策建议」（严格 4 条，每段 115–145 字 · 原则：零数字、零跨段重复、中立无主施动句）】
1. **零数字与禁请示腔红线**：
   - 标题与正文中**严禁出现任何阿拉伯数字（0–9）和百分号（%）**，严禁复读前文数据，严禁虚设量化考核 KPI（“一主两新三支撑”“一企一策”等固定中文专有词除外）。
   - **严禁出现“提请市级……”“恳请……”“请市政府……”等《请示》文种字眼**，统一采用规范《分析报告》客观无主施动句（如“深化政校企协同育人……”“强化部门与属地园区协同联动……”），确保对内审阅与向上呈报均自然得体。
2. **MECE 专属工具箱隔离 + 当期行业靶向铁律（严禁跨条串词、严禁生硬写“点名某某”！）**：
   - 仅第 1 条标题可使用“窗口”，其余三条标题严禁出现“窗口”；任何一条用过的核心机制词严禁在其他三条中再次出现：
   - **第 1 条【数字化监测与当期错峰调度】**（仅本条可用：时序监测、监测预警、余缺调剂、返乡）：紧扣本期季节节点（Q1 春风返岗 / Q2 毕业求职 / Q3 金九备货 / Q4 岁末稳产 / 年度跨期研判），聚焦本期缺工突出领域，依托企业用工时序监测预警机制动态锁定需求清单，开展返乡回引、镇村点对点送工与跨镇余缺调剂。
   - **第 2 条【惠企政策直达与分类专员护盘】**（仅本条可用：一企一策、专员、稳岗返还、扩岗补助、天门衣尚）：按当期真实涨跌反向开方——围绕纺织服装（擦亮“天门衣尚”品牌）及本期扩岗优势行业强化定向用工保障；针对本期实际减员回调或高流转的具体行业，派驻就业服务专员开展“一企一策”上门问诊，落实稳岗返还、扩岗补助直达快享，指导优化薪酬结构与新员工留存关怀。
   - **第 3 条【政校企订单育技与技能薪酬激励】**（仅本条可用：现代产业学院、订单定向培养、企业新型学徒制、技能等级）：面向技术迭代紧迫的先进制造赛道（与前两条提及行业错开），深化政校企协同育人，支持本地职业院校与链主企业共建现代产业学院、推行订单定向培养与企业新型学徒制，落实职业培训补贴，引导企业健全技能等级认定与岗位津贴、晋升通道挂钩激励。
   - **第 4 条【核心园区留工微配套与驻园驿站】**（仅本条可用：零工服务驿站、通勤专线、安居宿舍、子女就近入学；**严禁出现监测、预警、一企一策、专员、返乡、余缺调剂**）：立足侯口、多祥等头部承载镇区，做实下沉工业重镇的驻园零工服务驿站，强化跨部门与属地园区协同联动，推进乡镇至核心园区早晚定制通勤专线开通、职工安居宿舍盘活改造及骨干员工随迁子女就近入学保障，完善园区生活商业配套，主动融入武汉都市圈产业协同，构建“招得来、留得住”的园区生态。

【严格禁言与输出格式红线】
严禁输出任何开场白、说明或结语，必须且只能输出以下两个三级标题及各自编号 1–4 的段落，每段独占一行：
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
    return /(破瓶|强核配城|育匠才|促融合|保稳岗|微类|微度|微小|微式|微配套|政校企业|流转内因)/.test(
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
    const boastClichéRe = /(前期常态化招工送工.{0,12}托底)/;
    const missingFieldRe = /(尚待补全|未提供|暂无统计|数据缺失|有待补全)/;
    const contradictionRe = /(一般技能人才占比过高|技能人才占比过高)/;
    const metaPromptWordRe = /(具象点名|点名)/;

    conclusions.forEach((c, i) => {
        const full = `${c.title}${c.content}`;
        if (selfCriticismRe.test(full)) issues.push(`结论${i + 1}含自我否定表述`);
        if (petitionToneRe.test(full)) issues.push(`结论${i + 1}含请示文种字眼`);
        if (boastClichéRe.test(full)) issues.push(`结论${i + 1}含刻意表功套话`);
        if (missingFieldRe.test(full)) issues.push(`结论${i + 1}暴露缺失字段白话`);
        if (contradictionRe.test(full)) issues.push(`结论${i + 1}含技能占比矛盾病句`);
        if (metaPromptWordRe.test(full)) issues.push(`结论${i + 1}含提示词痕迹“点名”`);
    });

    suggestions.forEach((s, i) => {
        const full = `${s.title}${s.content}`;
        if (hasArabicDigitOrPercent(s.content)) issues.push(`建议${i + 1}含阿拉伯数字或百分号`);
        if (selfCriticismRe.test(full)) issues.push(`建议${i + 1}含自我否定表述`);
        if (petitionToneRe.test(full)) issues.push(`建议${i + 1}含“提请市级/恳请”越位请示腔`);
        if (missingFieldRe.test(full)) issues.push(`建议${i + 1}暴露缺失字段白话`);
        if (contradictionRe.test(full)) issues.push(`建议${i + 1}含技能占比矛盾病句`);
        if (metaPromptWordRe.test(full)) issues.push(`建议${i + 1}含提示词痕迹“点名”`);
    });

    return issues;
}

const EXCLUSIVE_MECHANISM_KEYWORDS = [
    '时序监测',
    '监测预警',
    '余缺调剂',
    '返乡',
    '一企一策',
    '专员',
    '稳岗返还',
    '天门衣尚',
    '产业学院',
    '新型学徒制',
    '订单定向',
    '定制通勤',
    '通勤专线',
    '子女就近入学',
    '零工服务驿站',
];

export function findSuggestionRepetitionIssues(suggestions: ConclusionItem[]): string[] {
    const issues: string[] = [];
    const texts = suggestions.map((s) => `${s.title}${s.content}`);

    for (const kw of EXCLUSIVE_MECHANISM_KEYWORDS) {
        const hitIndices: number[] = [];
        texts.forEach((t, idx) => {
            if (t.includes(kw)) hitIndices.push(idx + 1);
        });
        if (hitIndices.length > 1) {
            issues.push(`核心词“${kw}”在建议[${hitIndices.join(',')}]跨条重复`);
        }
    }

    if (texts[3]) {
        const s4Forbidden = ['监测', '预警', '一企一策', '专员', '余缺调剂'];
        for (const f of s4Forbidden) {
            if (texts[3].includes(f)) {
                issues.push(`建议4混入了应由前两条独占的“${f}”`);
            }
        }
    }

    const ALLOWED_SHARED = new Set(['一主两新三支撑', '高技能产业工', '技能产业工人', '就地就近就业']);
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
            issues.push(`短语“${ng}”在建议[${arr.join(',')}]重复`);
            if (issues.length >= 6) break;
        }
    }

    return issues;
}
