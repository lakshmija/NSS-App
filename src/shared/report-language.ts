/**
 * Report language support: English, Malayalam, or both side by side.
 *
 * The on-screen reports and both exports share these labels so a column
 * heading means the same thing everywhere. Excel stores real Unicode text
 * and spreadsheet apps fall back to a Malayalam-capable font automatically.
 * PDF headings follow the same choice; Malayalam runs are shaped by the
 * browser canvas and embedded as images because jsPDF's built-in Helvetica
 * font cannot encode Malayalam glyphs (see `export-pdf.ts`).
 *
 * This module is pure: no DOM, database or framework imports.
 */

export const REPORT_LANGUAGES = ['en', 'ml', 'both'] as const;
export type ReportLanguage = (typeof REPORT_LANGUAGES)[number];

/** Default both languages so Malayalam is visible without hunting for a setting. */
export const DEFAULT_REPORT_LANGUAGE: ReportLanguage = 'both';

export function isReportLanguage(value: string | undefined): value is ReportLanguage {
  return value === 'en' || value === 'ml' || value === 'both';
}

export type ReportTextKey =
  | 'reports'
  | 'report'
  | 'language'
  | 'academicYear'
  | 'currentAcademicYear'
  | 'noCurrentYear'
  | 'sessionsReport'
  | 'attendanceReport'
  | 'studentReport'
  | 'meetingsReport'
  | 'financeReport'
  | 'date'
  | 'activity'
  | 'activityType'
  | 'session'
  | 'description'
  | 'hours'
  | 'student'
  | 'enrollmentNumber'
  | 'batch'
  | 'grade'
  | 'stream'
  | 'present'
  | 'absent'
  | 'unmarked'
  | 'activityHours'
  | 'meetingHours'
  | 'activityPresent'
  | 'activityAbsent'
  | 'meetingPresent'
  | 'meetingAbsent'
  | 'meeting'
  | 'meetings'
  | 'activityPA'
  | 'meetingPA'
  | 'total'
  | 'totals'
  | 'sessions'
  | 'students'
  | 'status'
  | 'creditedHours'
  | 'incoming'
  | 'outgoing'
  | 'direction'
  | 'netRecordedFlow'
  | 'amount'
  | 'fundingCategory'
  | 'expenseCategory'
  | 'reference'
  | 'paymentMode'
  | 'state'
  | 'finance'
  | 'exportExcel'
  | 'exportPdf'
  | 'viewReport'
  | 'closeReport'
  | 'noSessions'
  | 'noStudents'
  | 'noMeetings'
  | 'noTransactions';

const TEXT: Record<ReportTextKey, { en: string; ml: string }> = {
  reports: { en: 'Reports', ml: 'റിപ്പോർട്ടുകൾ' },
  report: { en: 'Report', ml: 'റിപ്പോർട്ട്' },
  language: { en: 'Language', ml: 'ഭാഷ' },
  academicYear: { en: 'Academic year', ml: 'അധ്യയന വർഷം' },
  currentAcademicYear: { en: 'Current academic year', ml: 'നിലവിലെ അധ്യയന വർഷം' },
  noCurrentYear: {
    en: 'No current academic year is active, so there is no complete year to report.',
    ml: 'നിലവിൽ സജീവമായ അധ്യയന വർഷമില്ല, അതിനാൽ റിപ്പോർട്ട് ചെയ്യാൻ പൂർണ്ണ വർഷമില്ല.',
  },
  sessionsReport: { en: 'Sessions', ml: 'സെഷനുകൾ' },
  attendanceReport: { en: 'Attendance', ml: 'ഹാജർ' },
  studentReport: { en: 'Student report', ml: 'വിദ്യാർത്ഥി റിപ്പോർട്ട്' },
  meetingsReport: { en: 'Meetings', ml: 'യോഗങ്ങൾ' },
  financeReport: { en: 'Finance', ml: 'ധനകാര്യം' },
  date: { en: 'Date', ml: 'തീയതി' },
  activity: { en: 'Activity', ml: 'പ്രവർത്തനം' },
  activityType: { en: 'Activity type', ml: 'പ്രവർത്തന തരം' },
  session: { en: 'Session', ml: 'സെഷൻ' },
  description: { en: 'Description', ml: 'വിവരണം' },
  hours: { en: 'Hours', ml: 'മണിക്കൂർ' },
  student: { en: 'Student', ml: 'വിദ്യാർത്ഥി' },
  enrollmentNumber: { en: 'Enrollment number', ml: 'എൻറോൾമെന്റ് നമ്പർ' },
  batch: { en: 'Batch', ml: 'ബാച്ച്' },
  grade: { en: 'Grade', ml: 'ക്ലാസ്' },
  stream: { en: 'Stream', ml: 'സ്ട്രീം' },
  present: { en: 'Present', ml: 'ഹാജർ' },
  absent: { en: 'Absent', ml: 'അഭിഹാജർ' },
  unmarked: { en: 'Unmarked', ml: 'അടയാളപ്പെടുത്തിയിട്ടില്ല' },
  activityHours: { en: 'Activity hours', ml: 'പ്രവർത്തന മണിക്കൂർ' },
  meetingHours: { en: 'Meeting hours', ml: 'യോഗ മണിക്കൂർ' },
  activityPresent: { en: 'Activity present', ml: 'പ്രവർത്തനം ഹാജർ' },
  activityAbsent: { en: 'Activity absent', ml: 'പ്രവർത്തനം അഭിഹാജർ' },
  meetingPresent: { en: 'Meeting present', ml: 'യോഗം ഹാജർ' },
  meetingAbsent: { en: 'Meeting absent', ml: 'യോഗം അഭിഹാജർ' },
  meeting: { en: 'Meeting', ml: 'യോഗം' },
  meetings: { en: 'Meetings', ml: 'യോഗങ്ങൾ' },
  activityPA: { en: 'Activity P / A', ml: 'പ്രവർത്തനം ഹാജർ / അഭിഹാജർ' },
  meetingPA: { en: 'Meeting P / A', ml: 'യോഗം ഹാജർ / അഭിഹാജർ' },
  total: { en: 'Total', ml: 'ആകെ' },
  totals: { en: 'Totals', ml: 'ആകെത്തുക' },
  sessions: { en: 'Sessions', ml: 'സെഷനുകൾ' },
  students: { en: 'Students', ml: 'വിദ്യാർത്ഥികൾ' },
  status: { en: 'Status', ml: 'അവസ്ഥ' },
  creditedHours: { en: 'Hours credited', ml: 'ലഭിച്ച മണിക്കൂർ' },
  incoming: { en: 'Incoming', ml: 'വരവ്' },
  outgoing: { en: 'Outgoing', ml: 'ചെലവ്' },
  direction: { en: 'Direction', ml: 'ദിശ' },
  netRecordedFlow: { en: 'Net recorded flow', ml: 'ആകെ അറ്റ ഒഴുക്ക്' },
  amount: { en: 'Amount', ml: 'തുക' },
  fundingCategory: { en: 'Funding category', ml: 'ഫണ്ടിംഗ് വിഭാഗം' },
  expenseCategory: { en: 'Expense category', ml: 'ചെലവ് വിഭാഗം' },
  reference: { en: 'Reference', ml: 'റഫറൻസ്' },
  paymentMode: { en: 'Payment mode', ml: 'പേയ്‌മെന്റ് രീതി' },
  state: { en: 'State', ml: 'അവസ്ഥ' },
  finance: { en: 'Finance', ml: 'ധനകാര്യം' },
  exportExcel: { en: 'Export Excel', ml: 'Excel എക്സ്പോർട്ട്' },
  exportPdf: { en: 'Export PDF', ml: 'PDF എക്സ്പോർട്ട്' },
  viewReport: { en: 'View report', ml: 'റിപ്പോർട്ട് കാണുക' },
  closeReport: { en: 'Close report', ml: 'റിപ്പോർട്ട് അടയ്ക്കുക' },
  noSessions: { en: 'No sessions recorded this year.', ml: 'ഈ വർഷം സെഷനുകളൊന്നും രേഖപ്പെടുത്തിയിട്ടില്ല.' },
  noStudents: { en: 'No students enrolled this year.', ml: 'ഈ വർഷം വിദ്യാർത്ഥികളാരും ചേർന്നിട്ടില്ല.' },
  noMeetings: { en: 'No meetings recorded this year.', ml: 'ഈ വർഷം യോഗങ്ങളൊന്നും രേഖപ്പെടുത്തിയിട്ടില്ല.' },
  noTransactions: { en: 'No transactions recorded this year.', ml: 'ഈ വർഷം ഇടപാടുകളൊന്നും രേഖപ്പെടുത്തിയിട്ടില്ല.' },
};

/** Label the language choices themselves, always in both scripts. */
export const REPORT_LANGUAGE_LABELS: Record<ReportLanguage, string> = {
  en: 'English',
  ml: 'മലയാളം',
  both: 'English + മലയാളം',
};

/** Text in the requested language; `both` joins English and Malayalam. */
export function reportText(key: ReportTextKey, language: ReportLanguage): string {
  const entry = TEXT[key];
  if (language === 'en') return entry.en;
  if (language === 'ml') return entry.ml;
  return entry.en === entry.ml ? entry.en : `${entry.en} / ${entry.ml}`;
}

/** The Malayalam form of a key, used for Excel columns that carry a second label. */
export function reportTextMl(key: ReportTextKey): string {
  return TEXT[key].ml;
}
