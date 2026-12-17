export type QuestionType = "single" | "multiple" | "textarea";

export interface SurveyOption {
  code: string;
  label: string;
  hasOtherInput?: boolean;
}

export interface SurveyQuestion {
  id: string; // "q1" .. "q28"
  number: number; // 1 .. 28
  sectionId: string;
  title: string;
  type: QuestionType;
  required: boolean;
  options?: SurveyOption[];
  placeholder?: string;
}

export interface SurveySection {
  id: string;
  roman: string;
  title: string;
  subtitle?: string;
}

export type SurveyAnswers = Record<string, string | string[]>;
export type SurveyOtherTexts = Record<string, string>;

export const SURVEY_TITLE =
  "2026年度天门市外出务工经商人员返乡就业创业意愿情况调查问卷";

export const SURVEY_INTRO_SALUTATION = "尊敬的广大外出务工经商朋友们：";

export const SURVEY_INTRO_BODY =
  "您好！为全面掌握我市外出务工经商人员返乡就业、创业真实意愿，精准匹配我市特色产业体系用工和创业需求，优化本地就业创业扶持政策、搭建优质就业创业平台、完善配套服务保障，助力家乡人才回流和侨乡经济高质量发展，我们特开展本次问卷调查。本次问卷为匿名填写，所有数据仅用于统计调研和政策优化，无商业用途。问卷填写约2–3分钟，恳请您根据自身实际情况如实作答，感谢您的积极配合与大力支持！";

export const SURVEY_OUTRO =
  "再次感谢您抽出宝贵时间完成本次问卷！祝您工作顺利、万事顺遂！";

export const SURVEY_SECTIONS: SurveySection[] = [
  { id: "s1", roman: "一", title: "基本信息" },
  { id: "s2", roman: "二", title: "外出务工经商基本现状" },
  { id: "s3", roman: "三", title: "返乡就业创业整体意愿" },
  {
    id: "s4",
    roman: "四",
    title: "返乡就业意向调研",
    subtitle: "根据您的返乡就业意向为您呈现本组问题",
  },
  {
    id: "s5",
    roman: "五",
    title: "返乡创业意向调研",
    subtitle: "根据您的返乡创业意向为您呈现本组问题",
  },
  { id: "s6", roman: "六", title: "政策需求与服务保障诉求" },
];

export const SURVEY_QUESTIONS: SurveyQuestion[] = [
  // 一、基本信息
  {
    id: "q1",
    number: 1,
    sectionId: "s1",
    title: "您的性别",
    type: "single",
    required: true,
    options: [
      { code: "A", label: "男" },
      { code: "B", label: "女" },
    ],
  },
  {
    id: "q2",
    number: 2,
    sectionId: "s1",
    title: "您的年龄",
    type: "single",
    required: true,
    options: [
      { code: "A", label: "18-25周岁" },
      { code: "B", label: "26-35周岁" },
      { code: "C", label: "36-45周岁" },
      { code: "D", label: "46-55周岁" },
      { code: "E", label: "55周岁以上" },
    ],
  },
  {
    id: "q3",
    number: 3,
    sectionId: "s1",
    title: "您的最高学历",
    type: "single",
    required: true,
    options: [
      { code: "A", label: "小学及以下" },
      { code: "B", label: "初中" },
      { code: "C", label: "高中/中专/职高" },
      { code: "D", label: "大专/本科及以上" },
    ],
  },
  {
    id: "q4",
    number: 4,
    sectionId: "s1",
    title: "您是否有专业技能/职业资格证书",
    type: "single",
    required: true,
    options: [
      { code: "A", label: "无任何技能及证书" },
      { code: "B", label: "有普通实操技能（无证书）" },
      { code: "C", label: "持有初级职业资格证书" },
      { code: "D", label: "持有中、高级职业资格证书" },
      { code: "E", label: "拥有专项技术、职称证书" },
    ],
  },

  // 二、外出务工经商基本现状
  {
    id: "q5",
    number: 5,
    sectionId: "s2",
    title: "您外出务工经商年限",
    type: "single",
    required: true,
    options: [
      { code: "A", label: "1年以内" },
      { code: "B", label: "1-3年" },
      { code: "C", label: "4-10年" },
      { code: "D", label: "10年以上" },
    ],
  },
  {
    id: "q6",
    number: 6,
    sectionId: "s2",
    title: "您目前从业地区",
    type: "single",
    required: true,
    options: [
      { code: "A", label: "本市" },
      { code: "B", label: "省内其他城市" },
      { code: "C", label: "省外" },
      { code: "D", label: "境外" },
    ],
  },
  {
    id: "q7",
    number: 7,
    sectionId: "s2",
    title: "您目前从事的行业领域",
    type: "single",
    required: true,
    options: [
      { code: "A", label: "建筑工程、装修行业" },
      { code: "B", label: "制造业、工厂加工" },
      { code: "C", label: "餐饮、住宿、零售服务" },
      { code: "D", label: "物流、运输、快递行业" },
      { code: "E", label: "互联网、电商、新媒体" },
      { code: "F", label: "教育培训、文体服务" },
      { code: "G", label: "美容、维修、便民服务" },
      { code: "H", label: "自主个体经商" },
      { code: "I", label: "其他", hasOtherInput: true },
    ],
  },
  {
    id: "q8",
    number: 8,
    sectionId: "s2",
    title: "您目前的月均收入水平",
    type: "single",
    required: true,
    options: [
      { code: "A", label: "3000元及以下" },
      { code: "B", label: "3001-5000元" },
      { code: "C", label: "5001-8000元" },
      { code: "D", label: "8001-12000元" },
      { code: "E", label: "12000元以上" },
    ],
  },
  {
    id: "q9",
    number: 9,
    sectionId: "s2",
    title: "您目前的就业经营状态",
    type: "single",
    required: true,
    options: [
      { code: "A", label: "稳定在岗、长期务工" },
      { code: "B", label: "季节性务工、短期临时工" },
      { code: "C", label: "自主经商、正常经营" },
      { code: "D", label: "待业、间歇性务工" },
      { code: "E", label: "经营休整、暂时停业" },
    ],
  },
  {
    id: "q10",
    number: 10,
    sectionId: "s2",
    title: "您外出务工经商的主要原因",
    type: "multiple",
    required: true,
    options: [
      { code: "A", label: "外地薪资待遇更高，收入空间大" },
      { code: "B", label: "本地适配岗位少、产业匹配度低" },
      { code: "C", label: "外地行业资源多、发展机会广" },
      { code: "D", label: "专业技能本地无适配岗位" },
      { code: "E", label: "跟随亲友外出，抱团发展" },
      { code: "F", label: "子女、家属异地生活就学" },
      { code: "G", label: "其他", hasOtherInput: true },
    ],
  },

  // 三、返乡就业创业整体意愿
  {
    id: "q11",
    number: 11,
    sectionId: "s3",
    title: "您是否有返乡的想法",
    type: "single",
    required: true,
    options: [
      { code: "A", label: "强烈意愿，计划1年内返乡" },
      { code: "B", label: "有意愿，计划2-3年内返乡" },
      { code: "C", label: "观望状态，暂时不确定" },
      { code: "D", label: "意愿较低，短期内不考虑" },
      { code: "E", label: "完全无意愿，长期在外发展" },
    ],
  },
  {
    id: "q12",
    number: 12,
    sectionId: "s3",
    title: "如您返乡，您是想就业还是创业",
    type: "single",
    required: true,
    options: [
      { code: "A", label: "就业" },
      { code: "B", label: "创业" },
      { code: "C", label: "暂时不确定" },
    ],
  },
  {
    id: "q13",
    number: 13,
    sectionId: "s3",
    title: "若您暂无返乡意愿，主要原因是",
    type: "multiple",
    required: true,
    options: [
      { code: "A", label: "家乡薪资待遇偏低，收入差距大" },
      { code: "B", label: "家乡优质岗位少，产业发展空间受限" },
      { code: "C", label: "本地创业配套、产业链支撑不足" },
      { code: "D", label: "缺乏家乡就业创业人脉、资源" },
      { code: "E", label: "已适应外地生活，家人定居外地" },
      { code: "F", label: "天门返乡扶持政策知晓少、落地感知弱" },
      { code: "G", label: "其他", hasOtherInput: true },
    ],
  },
  {
    id: "q14",
    number: 14,
    sectionId: "s3",
    title: "吸引您返乡就业创业的核心因素",
    type: "multiple",
    required: true,
    options: [
      { code: "A", label: "就近照顾老人、陪伴子女，兼顾家庭" },
      { code: "B", label: "天门纺织服装等主导产业蓬勃发展，岗位充足" },
      { code: "C", label: "本地返乡就业创业补贴、贷款、场地等政策利好" },
      { code: "D", label: "返乡生活成本更低、生活更稳定" },
      { code: "E", label: "家乡基础设施完善，园区配套持续升级" },
      { code: "F", label: "乡土情怀，愿意回乡助力家乡发展" },
      { code: "G", label: "外地就业压力大、不稳定，想回乡安稳发展" },
      { code: "H", label: "其他", hasOtherInput: true },
    ],
  },

  // 四、返乡就业意向调研（仅12题选A作答）
  {
    id: "q15",
    number: 15,
    sectionId: "s4",
    title: "若返乡，您优先选择的天门本地适配岗位类型",
    type: "single",
    required: true,
    options: [
      { code: "A", label: "纺织服装产业：裁剪、缝纫、质检、智造操作工、印染技术" },
      { code: "B", label: "电子信息产业：智能终端、电子元器件、封装测试、精密操作" },
      { code: "C", label: "生物医药/精细化工：化验检测、生产操作、品质管控" },
      { code: "D", label: "装备制造产业：汽车零部件、纺织机械、智能家居制造、运维" },
      { code: "E", label: "农副产品深加工：食品加工、分拣包装、品控、生产线操作" },
      { code: "F", label: "园区配套：仓储物流、生产管理、行政文员、后勤运维" },
      { code: "G", label: "商贸电商：服装电商运营、直播带货、门店运营、市场销售" },
      { code: "H", label: "灵活就业、兼职岗位" },
      { code: "I", label: "其他", hasOtherInput: true },
    ],
  },
  {
    id: "q16",
    number: 16,
    sectionId: "s4",
    title: "您返乡就业期望的月均薪资待遇",
    type: "single",
    required: true,
    options: [
      { code: "A", label: "4000元及以下" },
      { code: "B", label: "4001-6000元" },
      { code: "C", label: "6001-8000元" },
      { code: "D", label: "8001-10000元" },
      { code: "E", label: "10000元以上" },
    ],
  },
  {
    id: "q17",
    number: 17,
    sectionId: "s4",
    title: "您就业最关注的核心条件",
    type: "multiple",
    required: true,
    options: [
      { code: "A", label: "薪资待遇、五险一金、福利保障" },
      { code: "B", label: "工作稳定性、作息时长" },
      { code: "C", label: "岗位发展空间、晋升机制" },
      { code: "D", label: "工作环境、劳动强度" },
      { code: "E", label: "通勤距离、离家远近" },
      { code: "F", label: "本地园区企业规模、正规程度" },
      { code: "G", label: "与自身技能、天门主导产业适配度" },
    ],
  },
  {
    id: "q18",
    number: 18,
    sectionId: "s4",
    title: "您是否愿意参加天门本地产业定向职业技能培训",
    type: "single",
    required: true,
    options: [
      { code: "A", label: "非常愿意，希望针对性适配本地产业岗位" },
      { code: "B", label: "愿意，按需参加基础产业技能培训" },
      { code: "C", label: "无所谓，看培训内容和就业对接政策" },
      { code: "D", label: "不愿意，现有技能足够" },
    ],
  },
  {
    id: "q19",
    number: 19,
    sectionId: "s4",
    title: "您最需要的天门特色产业技能培训类型",
    type: "multiple",
    required: true,
    options: [
      {
        code: "A",
        label: "纺织服装类：高端缝纫、服装制版、面料质检、智能纺织设备操作、服装电商运营、直播",
      },
      {
        code: "B",
        label: "电子信息类：电子元件组装、精密检测、半导体封装、智能终端操作",
      },
      {
        code: "C",
        label: "装备制造类：机械操作、数控技术、汽车零部件加工、设备运维",
      },
      {
        code: "D",
        label: "生物医药化工类：化验基础、产品质检、安全生产操作",
      },
      {
        code: "E",
        label: "农产加工类：农产品精深加工、食品保鲜、流水线操作技能",
      },
      {
        code: "F",
        label: "电商商贸类：短视频直播、天门特产线上销售",
      },
      {
        code: "G",
        label: "通用技能类：办公文职、仓储物流、企业管理、安全生产",
      },
      { code: "H", label: "其他", hasOtherInput: true },
    ],
  },

  // 五、返乡创业意向调研（仅12题选B作答）
  {
    id: "q20",
    number: 20,
    sectionId: "s5",
    title: "若返乡创业，您的创业规划时长",
    type: "single",
    required: true,
    options: [
      { code: "A", label: "1年内启动" },
      { code: "B", label: "2-3年内启动" },
      { code: "C", label: "3-5年内启动" },
      { code: "D", label: "暂无具体时间规划" },
    ],
  },
  {
    id: "q21",
    number: 21,
    sectionId: "s5",
    title: "您返乡优先考虑进入哪个产业",
    type: "multiple",
    required: true,
    options: [
      { code: "A", label: "纺织服装产业" },
      { code: "B", label: "电子信息配套" },
      { code: "C", label: "生物医药与精细化工" },
      { code: "D", label: "装备制造配套" },
      { code: "E", label: "农副产品深加工" },
      { code: "F", label: "乡村新业态" },
      { code: "G", label: "商贸服务业" },
      { code: "H", label: "其他", hasOtherInput: true },
    ],
  },
  {
    id: "q22",
    number: 22,
    sectionId: "s5",
    title: "您返乡创业的资金预算",
    type: "single",
    required: true,
    options: [
      { code: "A", label: "5万元以内" },
      { code: "B", label: "5-20万元" },
      { code: "C", label: "20-50万元" },
      { code: "D", label: "50-100万元" },
      { code: "E", label: "100万元以上" },
    ],
  },
  {
    id: "q23",
    number: 23,
    sectionId: "s5",
    title: "您创业资金主要来源",
    type: "multiple",
    required: true,
    options: [
      { code: "A", label: "个人积蓄" },
      { code: "B", label: "亲友借贷" },
      { code: "C", label: "银行贷款、创业贴息贷款" },
      { code: "D", label: "天门本地返乡创业补贴、产业扶持资金" },
      { code: "E", label: "合伙人入股投资" },
      { code: "F", label: "其他", hasOtherInput: true },
    ],
  },
  {
    id: "q24",
    number: 24,
    sectionId: "s5",
    title: "您返乡创业最担心的困难和风险",
    type: "multiple",
    required: true,
    options: [
      { code: "A", label: "资金不足、融资困难、创业贷款门槛高" },
      { code: "B", label: "缺乏本地产业创业经验、经营管理能力不足" },
      { code: "C", label: "本地产业链配套不成熟、市场客源不足、竞争压力大" },
      { code: "D", label: "园区场地租赁、生产运营成本过高" },
      { code: "E", label: "缺乏纺织服装、电子、制造等行业专业技术指导" },
      { code: "F", label: "不熟悉天门产业扶持政策" },
      { code: "G", label: "其他", hasOtherInput: true },
    ],
  },

  // 六、政策需求与服务保障诉求
  {
    id: "q25",
    number: 25,
    sectionId: "s6",
    title: "您是否了解天门市返乡就业创业、特色产业扶持相关政策",
    type: "single",
    required: true,
    options: [
      { code: "A", label: "非常了解，详细知晓各类产业补贴、创业贷款、用工政策" },
      { code: "B", label: "基本了解，知晓部分核心扶持政策" },
      { code: "C", label: "略有耳闻，不熟悉具体内容" },
      { code: "D", label: "完全不了解" },
    ],
  },
  {
    id: "q26",
    number: 26,
    sectionId: "s6",
    title: "您最希望政府提供的天门本地化返乡就业服务",
    type: "multiple",
    required: true,
    options: [
      { code: "A", label: "推送优质岗位、专场招聘会" },
      { code: "B", label: "免费产业定向技能培训、岗前实训、就业对接" },
      { code: "C", label: "职业规划、岗位匹配、求职一对一帮扶" },
      { code: "D", label: "五险一金、劳动权益保障咨询" },
      { code: "E", label: "异地社保转移、档案管理服务" },
      { code: "F", label: "本地重点企业薪资、用工诚信公示" },
      { code: "G", label: "子女入学、家属就业、安居配套服务" },
    ],
  },
  {
    id: "q27",
    number: 27,
    sectionId: "s6",
    title: "您最希望政府提供的天门本地化返乡创业服务",
    type: "multiple",
    required: true,
    options: [
      { code: "A", label: "产业创业贴息贷款、初创补贴、税费减免" },
      { code: "B", label: "针对服装、电商等行业的免费创业培训、经营指导" },
      { code: "C", label: "创业孵化基地、产业园区场地扶持、小微企业入驻帮扶" },
      { code: "D", label: "证照代办、简化创业审批、安全生产指导服务" },
      { code: "E", label: "对接本地产业链资源、货源渠道、企业配套合作平台" },
      { code: "F", label: "天门产业政策宣讲、一对一创业咨询帮扶" },
      { code: "G", label: "创业风险指导、法律援助、市场推广支持" },
    ],
  },
  {
    id: "q28",
    number: 28,
    sectionId: "s6",
    title: "对于天门市产业发展、人才引进、返乡就业创业工作，您有什么宝贵意见和建议？",
    type: "textarea",
    required: false,
    placeholder: "欢迎分享您的真实想法、期望或具体建议（选填，不超过1000字）",
  },
];

export const QUESTION_MAP: Record<string, SurveyQuestion> = Object.fromEntries(
  SURVEY_QUESTIONS.map((q) => [q.id, q])
);

const EMPLOYMENT_QUESTION_IDS = new Set(["q15", "q16", "q17", "q18", "q19"]);
const ENTREPRENEURSHIP_QUESTION_IDS = new Set(["q20", "q21", "q22", "q23", "q24"]);
const Q11_TRIGGER_Q13 = new Set(["C", "D", "E"]);

export function isQuestionVisible(questionId: string, answers: SurveyAnswers): boolean {
  if (questionId === "q13") {
    const q11 = answers.q11;
    return typeof q11 === "string" && Q11_TRIGGER_Q13.has(q11);
  }
  if (EMPLOYMENT_QUESTION_IDS.has(questionId)) {
    return answers.q12 === "A";
  }
  if (ENTREPRENEURSHIP_QUESTION_IDS.has(questionId)) {
    return answers.q12 === "B";
  }
  return Boolean(QUESTION_MAP[questionId]);
}

export function isSectionVisible(sectionId: string, answers: SurveyAnswers): boolean {
  if (sectionId === "s4") return answers.q12 === "A";
  if (sectionId === "s5") return answers.q12 === "B";
  return true;
}

export function getVisibleQuestions(answers: SurveyAnswers): SurveyQuestion[] {
  return SURVEY_QUESTIONS.filter((q) => isQuestionVisible(q.id, answers));
}

export function getVisibleDisplayNumberMap(answers: SurveyAnswers): Record<string, number> {
  const visible = getVisibleQuestions(answers);
  const map: Record<string, number> = {};
  visible.forEach((q, idx) => {
    map[q.id] = idx + 1;
  });
  return map;
}

export function isQuestionAnswered(question: SurveyQuestion, answers: SurveyAnswers): boolean {
  const val = answers[question.id];
  if (question.type === "single") {
    return typeof val === "string" && val.length > 0;
  }
  if (question.type === "multiple") {
    return Array.isArray(val) && val.length > 0;
  }
  return typeof val === "string" && val.trim().length > 0;
}

export function getOtherOptionCode(question: SurveyQuestion): string | null {
  const opt = question.options?.find((o) => o.hasOtherInput);
  return opt ? opt.code : null;
}

export function isOtherOptionSelected(question: SurveyQuestion, answers: SurveyAnswers): boolean {
  const otherCode = getOtherOptionCode(question);
  if (!otherCode) return false;
  const val = answers[question.id];
  if (question.type === "single") return val === otherCode;
  if (question.type === "multiple") return Array.isArray(val) && val.includes(otherCode);
  return false;
}

export interface ValidationResult {
  valid: boolean;
  missingQuestionIds: string[];
  sanitizedAnswers: SurveyAnswers;
  sanitizedOtherTexts: SurveyOtherTexts;
}

export function validateAndSanitizeSubmission(
  rawAnswers: SurveyAnswers,
  rawOtherTexts: SurveyOtherTexts
): ValidationResult {
  const sanitizedAnswers: SurveyAnswers = {};
  const sanitizedOtherTexts: SurveyOtherTexts = {};
  const missingQuestionIds: string[] = [];

  const sanitizeOne = (q: SurveyQuestion): string | string[] | undefined => {
    const raw = rawAnswers[q.id];
    if (q.type === "single") {
      if (typeof raw !== "string") return undefined;
      const validCodes = new Set(q.options?.map((o) => o.code) ?? []);
      return validCodes.has(raw) ? raw : undefined;
    }
    if (q.type === "multiple") {
      if (!Array.isArray(raw)) return undefined;
      const validCodes = new Set(q.options?.map((o) => o.code) ?? []);
      const deduped = Array.from(
        new Set(raw.filter((v) => typeof v === "string" && validCodes.has(v)))
      );
      const ordered = (q.options ?? []).map((o) => o.code).filter((c) => deduped.includes(c));
      return ordered.length > 0 ? ordered : undefined;
    }
    if (typeof raw === "string") {
      const trimmed = raw.trim().slice(0, 1000);
      return trimmed.length > 0 ? trimmed : undefined;
    }
    return undefined;
  };

  const cleanQ11 = sanitizeOne(QUESTION_MAP.q11);
  const cleanQ12 = sanitizeOne(QUESTION_MAP.q12);
  const triggerAnswers: SurveyAnswers = {};
  if (cleanQ11) triggerAnswers.q11 = cleanQ11;
  if (cleanQ12) triggerAnswers.q12 = cleanQ12;

  for (const q of SURVEY_QUESTIONS) {
    if (!isQuestionVisible(q.id, triggerAnswers)) {
      continue;
    }
    const cleanVal = sanitizeOne(q);
    if (cleanVal !== undefined) {
      sanitizedAnswers[q.id] = cleanVal;
      if (isOtherOptionSelected(q, sanitizedAnswers)) {
        const rawOther = rawOtherTexts[q.id];
        if (typeof rawOther === "string" && rawOther.trim().length > 0) {
          sanitizedOtherTexts[q.id] = rawOther.trim().slice(0, 200);
        }
      }
    } else if (q.required) {
      missingQuestionIds.push(q.id);
    }
  }

  return {
    valid: missingQuestionIds.length === 0,
    missingQuestionIds,
    sanitizedAnswers,
    sanitizedOtherTexts,
  };
}

export function formatAnswerForDisplay(
  question: SurveyQuestion,
  answers: SurveyAnswers,
  otherTexts: SurveyOtherTexts
): string {
  const val = answers[question.id];
  if (val === undefined || val === null) return "";
  if (question.type === "textarea") {
    return typeof val === "string" ? val : "";
  }
  const optionLookup = new Map((question.options ?? []).map((o) => [o.code, o]));
  const formatCode = (code: string) => {
    const opt = optionLookup.get(code);
    if (!opt) return code;
    const base = `${opt.code}.${opt.label}`;
    if (opt.hasOtherInput && otherTexts[question.id]) {
      return `${base}（${otherTexts[question.id]}）`;
    }
    return base;
  };

  if (question.type === "single" && typeof val === "string") {
    return formatCode(val);
  }
  if (question.type === "multiple" && Array.isArray(val)) {
    return val.map(formatCode).join("；");
  }
  return "";
}

export interface StoredResponseRecord {
  id: number;
  receiptCode: string;
  answers: SurveyAnswers;
  otherTexts: SurveyOtherTexts;
  durationSeconds: number;
  submittedAt: string | Date;
}

export interface OptionStat {
  code: string;
  label: string;
  count: number;
  percentage: number;
}

export interface QuestionStat {
  id: string;
  number: number;
  sectionId: string;
  title: string;
  type: QuestionType;
  answeredCount: number;
  options: OptionStat[];
  otherEntries: string[];
}

export interface SurveyAnalytics {
  totalResponses: number;
  todayResponses: number;
  avgDurationSeconds: number;
  returnWillingCount: number; // Q11 A or B
  returnWillingRate: number;
  employmentIntentCount: number; // Q12 A
  entrepreneurshipIntentCount: number; // Q12 B
  undecidedIntentCount: number; // Q12 C
  noReturnReasonCount: number; // Q13 answered
  questionStats: QuestionStat[];
  suggestions: Array<{
    id: number;
    receiptCode: string;
    text: string;
    submittedAt: string;
  }>;
}

export function computeSurveyAnalytics(records: StoredResponseRecord[]): SurveyAnalytics {
  const totalResponses = records.length;
  const now = new Date();
  const toBeijingDateKey = (d: Date) =>
    new Intl.DateTimeFormat("zh-CN", {
      timeZone: "Asia/Shanghai",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(d);
  const todayKey = toBeijingDateKey(now);

  let todayResponses = 0;
  let durationSum = 0;
  let returnWillingCount = 0;
  let employmentIntentCount = 0;
  let entrepreneurshipIntentCount = 0;
  let undecidedIntentCount = 0;
  let noReturnReasonCount = 0;

  for (const r of records) {
    const dt = r.submittedAt instanceof Date ? r.submittedAt : new Date(r.submittedAt);
    if (!Number.isNaN(dt.getTime()) && toBeijingDateKey(dt) === todayKey) todayResponses++;
    durationSum += Math.max(0, Number(r.durationSeconds) || 0);
    if (r.answers.q11 === "A" || r.answers.q11 === "B") returnWillingCount++;
    if (r.answers.q12 === "A") employmentIntentCount++;
    else if (r.answers.q12 === "B") entrepreneurshipIntentCount++;
    else if (r.answers.q12 === "C") undecidedIntentCount++;
    if (Array.isArray(r.answers.q13) && r.answers.q13.length > 0) noReturnReasonCount++;
  }

  const questionStats: QuestionStat[] = SURVEY_QUESTIONS.filter(
    (q) => q.type !== "textarea"
  ).map((q) => {
    const counts = new Map<string, number>((q.options ?? []).map((o) => [o.code, 0]));
    const otherEntries: string[] = [];
    let answeredCount = 0;

    for (const r of records) {
      const val = r.answers[q.id];
      if (q.type === "single" && typeof val === "string" && counts.has(val)) {
        answeredCount++;
        counts.set(val, (counts.get(val) ?? 0) + 1);
        if (r.otherTexts?.[q.id]) otherEntries.push(r.otherTexts[q.id]);
      } else if (q.type === "multiple" && Array.isArray(val) && val.length > 0) {
        answeredCount++;
        for (const code of val) {
          if (counts.has(code)) {
            counts.set(code, (counts.get(code) ?? 0) + 1);
          }
        }
        if (r.otherTexts?.[q.id]) otherEntries.push(r.otherTexts[q.id]);
      }
    }

    const options: OptionStat[] = (q.options ?? []).map((o) => {
      const count = counts.get(o.code) ?? 0;
      const percentage =
        answeredCount > 0 ? Math.round((count / answeredCount) * 1000) / 10 : 0;
      return { code: o.code, label: o.label, count, percentage };
    });

    return {
      id: q.id,
      number: q.number,
      sectionId: q.sectionId,
      title: q.title,
      type: q.type,
      answeredCount,
      options,
      otherEntries,
    };
  });

  const suggestions = records
    .filter((r) => typeof r.answers.q28 === "string" && r.answers.q28.trim().length > 0)
    .map((r) => ({
      id: r.id,
      receiptCode: r.receiptCode,
      text: String(r.answers.q28).trim(),
      submittedAt:
        r.submittedAt instanceof Date ? r.submittedAt.toISOString() : String(r.submittedAt),
    }));

  return {
    totalResponses,
    todayResponses,
    avgDurationSeconds: totalResponses > 0 ? Math.round(durationSum / totalResponses) : 0,
    returnWillingCount,
    returnWillingRate:
      totalResponses > 0 ? Math.round((returnWillingCount / totalResponses) * 1000) / 10 : 0,
    employmentIntentCount,
    entrepreneurshipIntentCount,
    undecidedIntentCount,
    noReturnReasonCount,
    questionStats,
    suggestions,
  };
}

export function buildCanonicalExportRows(
  records: StoredResponseRecord[]
): Array<Record<string, string | number>> {
  const formatBeijingTime = (value: string | Date) => {
    const d = value instanceof Date ? value : new Date(value);
    return new Intl.DateTimeFormat("zh-CN", {
      timeZone: "Asia/Shanghai",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    }).format(d);
  };

  return records.map((r, index) => {
    const row: Record<string, string | number> = {
      序号: index + 1,
      回执编号: r.receiptCode,
      提交时间: formatBeijingTime(r.submittedAt),
      "填写耗时(秒)": r.durationSeconds,
    };
    for (const q of SURVEY_QUESTIONS) {
      const colName = `Q${q.number}.${q.title}`;
      row[colName] = formatAnswerForDisplay(q, r.answers, r.otherTexts);
    }
    return row;
  });
}
