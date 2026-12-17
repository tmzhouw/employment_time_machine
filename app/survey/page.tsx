import type { Metadata } from 'next';
import { SurveyFormClient } from '@/components/Survey/SurveyFormClient';

export const metadata: Metadata = {
  title: '2026年度天门市外出务工经商人员返乡就业创业意愿情况调查问卷',
  description:
    '天门市人力资源和社会保障局2026年度外出务工经商人员返乡就业创业意愿情况线上调研问卷，全程匿名、严格保密。',
};

export default function PublicSurveyPage() {
  return <SurveyFormClient />;
}
