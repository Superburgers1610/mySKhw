import {
  CalendarIcon,
  HomeworkIcon,
  MegaphoneIcon,
  PersonIcon,
  ProjectIcon,
  QuizIcon,
  TestIcon,
  type IconComponent,
} from '@/components/icons';
import type { ItemType } from '@/domain/types';

// One icon per type; Personal uses Person.
const ICONS: Record<ItemType | 'PERSONAL', IconComponent> = {
  HOMEWORK: HomeworkIcon,
  TEST: TestIcon,
  QUIZ: QuizIcon,
  PROJECT: ProjectIcon,
  EVENT: CalendarIcon,
  ANNOUNCEMENT: MegaphoneIcon,
  PERSONAL: PersonIcon,
};

/** Decorative type icon; pair it with visible or visually hidden type text. */
export function TypeIcon({
  type,
  size = 16,
  className,
}: {
  type: ItemType | 'PERSONAL';
  size?: number;
  className?: string;
}) {
  const Icon = ICONS[type];
  return <Icon size={size} className={className} />;
}
