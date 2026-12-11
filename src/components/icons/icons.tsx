// The custom icon set, drawn as inline SVG. No Lucide.
import { createIcon } from './Icon';

const dot = (cx: number, cy: number, r = 1.1) => (
  <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r={r} fill="currentColor" stroke="none" />
);

// ── Navigation ──
export const HubIcon = createIcon(
  'Hub',
  <>
    <path d="M9 7h11M9 12h11M9 17h11" />
    {dot(5, 7)}
    {dot(5, 12)}
    {dot(5, 17)}
  </>,
);
export const ScheduleIcon = createIcon(
  'Schedule',
  <>
    <rect x="4" y="5.5" width="16" height="14.5" rx="2.5" />
    <path d="M4 10h16M9 3.5v3M15 3.5v3M8.5 14h2M13.5 14h2" />
  </>,
);
export const TimetableIcon = createIcon(
  'Timetable',
  <>
    <rect x="4" y="4.5" width="16" height="15" rx="2.5" />
    <path d="M4 9.5h16M4 14.5h16M9.5 9.5v10" />
  </>,
);
export const ClassIcon = createIcon(
  'Class',
  <>
    <circle cx="9" cy="9" r="3.2" />
    <path d="M3.5 19c.8-2.9 3-4.4 5.5-4.4s4.7 1.5 5.5 4.4" />
    <path d="M15.5 6.4a3 3 0 0 1 0 5.4M17 14.8c1.7.5 2.9 1.9 3.5 4.2" />
  </>,
);
export const MeIcon = createIcon(
  'Me',
  <>
    <circle cx="12" cy="12" r="8.5" />
    <circle cx="12" cy="10" r="2.8" />
    <path d="M7.3 17.6c1.2-1.8 2.9-2.7 4.7-2.7s3.5.9 4.7 2.7" />
  </>,
);
export const OverviewIcon = createIcon(
  'Overview',
  <>
    <rect x="4" y="4" width="7" height="9" rx="2" />
    <rect x="13" y="4" width="7" height="5" rx="2" />
    <rect x="4" y="15" width="7" height="5" rx="2" />
    <rect x="13" y="11" width="7" height="9" rx="2" />
  </>,
);

// ── Actions ──
export const SearchIcon = createIcon(
  'Search',
  <>
    <circle cx="10.5" cy="10.5" r="6" />
    <path d="m15 15 5 5" />
  </>,
);
export const FilterIcon = createIcon('Filter', <path d="M4 7h16M7 12h10M10 17h4" />);
export const CloseIcon = createIcon('Close', <path d="M17 7 7 17M7 7l10 10" />);
export const PlusIcon = createIcon('Plus', <path d="M12 5v14M5 12h14" />);
export const RefreshIcon = createIcon(
  'Refresh',
  <>
    <path d="M19.5 12a7.5 7.5 0 1 1-2.4-5.5" />
    <path d="M19.5 4.5v4h-4" />
  </>,
);
export const BackIcon = createIcon('Back', <path d="m14.5 6-6 6 6 6" />);
export const ChevronIcon = createIcon('Chevron', <path d="m9.5 6 6 6-6 6" />);
export const ChevronDownIcon = createIcon('ChevronDown', <path d="m6 9.5 6 6 6-6" />);
export const CheckIcon = createIcon('Check', <path d="m5 12.5 4.5 4.5L19 7.5" />);
export const CopyIcon = createIcon(
  'Copy',
  <>
    <rect x="8" y="8" width="12" height="12" rx="2.5" />
    <path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" />
  </>,
);
export const ShareIcon = createIcon(
  'Share',
  <path d="M12 15V4M8 8l4-4 4 4M5 13v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5" />,
);
export const EditIcon = createIcon(
  'Edit',
  <>
    <path d="M4 20h4L19 9l-4-4L4 16v4z" />
    <path d="m13.5 6.5 4 4" />
  </>,
);
export const DeleteIcon = createIcon('Delete', <path d="M5 7h14M10 7V5h4v2M7 7l1 13h8l1-13" />);
export const DragIcon = createIcon(
  'Drag',
  <>
    {dot(9, 7, 1.4)}
    {dot(15, 7, 1.4)}
    {dot(9, 12, 1.4)}
    {dot(15, 12, 1.4)}
    {dot(9, 17, 1.4)}
    {dot(15, 17, 1.4)}
  </>,
);
export const MoreIcon = createIcon(
  'More',
  <>
    {dot(6, 12, 1.6)}
    {dot(12, 12, 1.6)}
    {dot(18, 12, 1.6)}
  </>,
);

// ── Objects and status ──
export const MegaphoneIcon = createIcon(
  'Megaphone',
  <>
    <path d="M4 10v4h3l7 4V6l-7 4H4z" />
    <path d="M17.5 9.5a3.6 3.6 0 0 1 0 5" />
  </>,
);
export const CalendarIcon = createIcon(
  'Calendar',
  <>
    <rect x="4" y="5.5" width="16" height="14.5" rx="2.5" />
    <path d="M4 10h16M9 3.5v3M15 3.5v3" />
  </>,
);
export const ClockIcon = createIcon(
  'Clock',
  <>
    <circle cx="12" cy="12" r="8" />
    <path d="M12 7.5V12l3 2" />
  </>,
);
export const WorkloadIcon = createIcon('Workload', <path d="M5 18V13M10 18V9M15 18V11M20 18V6" />);
export const PersonIcon = createIcon(
  'Person',
  <>
    <circle cx="12" cy="8.5" r="3.2" />
    <path d="M5.5 19.5c1.2-3 3.6-4.6 6.5-4.6s5.3 1.6 6.5 4.6" />
  </>,
);
export const LockIcon = createIcon(
  'Lock',
  <>
    <rect x="5" y="10.5" width="14" height="9.5" rx="2" />
    <path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" />
  </>,
);
export const AlertIcon = createIcon(
  'Alert',
  <>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7.5v5M12 16.5h.01" />
  </>,
);
export const InfoIcon = createIcon(
  'Info',
  <>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 11v5.5M12 7.5h.01" />
  </>,
);
export const WrenchIcon = createIcon(
  'Wrench',
  <path d="M14.5 5.5a4 4 0 0 0-5 5L4.5 15.5a1.8 1.8 0 0 0 2.5 2.5l5-5a4 4 0 0 0 5-5l-2.3 2.3-2.2-.3-.3-2.2z" />,
);
export const DoneIcon = createIcon(
  'Done',
  <>
    <circle cx="12" cy="12" r="9" />
    <path d="m8 12.3 2.8 2.8L16 9.8" />
  </>,
);

// ── Item types (one per type; Personal uses Person) ──
export const HomeworkIcon = createIcon(
  'Homework',
  <>
    <path d="M6 3.5h9l3 3V20a.5.5 0 0 1-.5.5h-11A.5.5 0 0 1 6 20V3.5z" />
    <path d="M9 10h6M9 14h6M9 18h3" />
  </>,
);
export const TestIcon = createIcon(
  'Test',
  <>
    <path d="M6 3.5h9l3 3V20a.5.5 0 0 1-.5.5h-11A.5.5 0 0 1 6 20V3.5z" />
    <path d="m9 13.5 2.2 2.2L15.5 11" />
  </>,
);
export const QuizIcon = createIcon(
  'Quiz',
  <>
    <path d="m4 7 1.5 1.5L8 6M4 13l1.5 1.5L8 12" />
    <path d="M11 7.3h9M11 13.3h9M11 19h9M5 19h.01" />
  </>,
);
export const ProjectIcon = createIcon(
  'Project',
  <>
    <path d="m12 4 8.5 4.3L12 12.6 3.5 8.3 12 4z" />
    <path d="m3.5 12.2 8.5 4.3 8.5-4.3M3.5 16l8.5 4.3 8.5-4.3" />
  </>,
);

// ── Settings ──
export const SunIcon = createIcon(
  'Sun',
  <path d="M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 2.5v2M12 19.5v2M4.5 12h-2M21.5 12h-2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4" />,
);
export const GlobeIcon = createIcon(
  'Globe',
  <path d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3z" />,
);
export const BellIcon = createIcon(
  'Bell',
  <path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15L6 16zM10 20.5a2 2 0 0 0 4 0" />,
);
export const PhoneIcon = createIcon(
  'Phone',
  <path d="M8 3h8a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM11 18h2" />,
);
export const HelpIcon = createIcon(
  'Help',
  <path d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6M12 17h.01" />,
);
export const ShieldIcon = createIcon(
  'Shield',
  <path d="M12 3 5 6v5c0 4.5 3 8.3 7 10 4-1.7 7-5.5 7-10V6l-7-3z" />,
);
