export interface CookieRec {
  name: string;
  value: string;
  domain: string;
  path: string;
}

export interface WechatConfig {
  enabled: boolean;
  mode: "webservice" | "webhook";
  url: string;
  sys_flag: string;
  sys_id: string;
  sys_id_pass: string;
  user_type: string;
  target_erp: string;
  webhook_url: string;
  auto_notify_report: boolean;
  auto_notify_mr: boolean;
  template_report: string;
  template_mr: string;
  template_test: string;
  template_miss: string;
}

export interface WorktimeConfig {
  ip: string;
  space_id: string;
  role_name: string;
  branch_ref: string;
  branch_user_tag?: string;
  branch_default_reviewers: Record<string, string>;
  wechat_config: WechatConfig;
  miss_check_members: Array<{ name: string; erp: string }>;
  branch_projects: string[];
  uat_default_handler: Record<string, unknown>;
}

export interface Settings {
  dataRoot: string;
  cookies: CookieRec[];
  worktime: WorktimeConfig;
  lastUser?: WhoamiResult | null;
  portable?: boolean;
  dataRootResolved?: string;
}

export type ProjectKind = "work" | "life";

export interface Project {
  id: string;
  name: string;
  kind: ProjectKind;
  icon: string;
  color: string;
  builtin: boolean;
  createdAt: string;
  parentId?: string | null;
  folderName?: string;
}

export interface ProjectFsEntry {
  name: string;
  relPath: string;
  isDir: boolean;
  size: number;
  modifiedAt: string;
  ext: string;
  isTextEditable: boolean;
  linkedProjectId?: string | null;
  isTaskDir?: boolean;
}

export interface ProjectFsListing {
  projectId: string;
  rootAbsPath: string;
  currentRelPath: string;
  entries: ProjectFsEntry[];
}

export interface Subtask {
  id: string;
  title: string;
  done: boolean;
}

export type RepeatRule = "none" | "daily" | "workdays" | "weekly" | "monthly";

export interface Todo {
  id: string;
  projectId: string;
  title: string;
  note: string;
  date: string | null;
  time: string | null;
  priority: 1 | 2 | 3; // 1=高, 2=中, 3=低
  done: boolean;
  taskCode: string | null;
  templateId: string | null;
  createdAt: string;
  doneAt: string | null;
  tags: string[];
  repeat: RepeatRule;
  subtasks: Subtask[];
  pomodoros: number;
  spawnedNext?: boolean;
}

export interface ToggleTodoResult {
  todo: Todo;
  spawned: Todo | null;
}

export interface Habit {
  id: string;
  name: string;
  icon: string;
  color: string;
  frequency: "daily" | "weekly";
  targetPerWeek: number;
  reminderTime: string | null;
  archived: boolean;
  createdAt: string;
  checkins: string[];
}

export interface Countdown {
  id: string;
  title: string;
  targetDate: string;
  category: string;
  annual: boolean;
  note: string;
  color: string;
  createdAt: string;
}

export interface JournalSummary {
  date: string;
  mood: number;
  energy: number;
  tags: string[];
  preview: string;
  path: string;
}

export interface JournalEntry {
  date: string;
  mood: number;
  energy: number;
  tags: string[];
  content: string;
  exists: boolean;
  path: string;
}

export type BackupMode = "mirror" | "zip";
export type BackupTargetType = "local_sync" | "webdav";

export interface BackupTask {
  id: string;
  name: string;
  sourceDir: string;
  enabled: boolean;
  mode: BackupMode;
  targetType: BackupTargetType;
  localTargetDir: string;
  webdavUrl: string;
  webdavUser: string;
  webdavPass: string;
  webdavRemoteDir: string;
  excludePatterns: string[];
  keepVersions: number;
  autoIntervalMinutes: number;
  lastRunAt?: string | null;
  lastStatus?: string | null;
  lastSummary?: string | null;
}

export interface BackupRecord {
  id: string;
  taskId: string;
  taskName: string;
  startedAt: string;
  finishedAt: string;
  mode: string;
  targetType: string;
  status: string;
  filesCopied: number;
  filesSkipped: number;
  totalBytes: number;
  artifactName: string;
  message: string;
}

export interface BackupConfig {
  tasks: BackupTask[];
  history: BackupRecord[];
}

export interface BackupProgress {
  taskId: string;
  phase: string;
  current: number;
  total: number;
  currentFile: string;
}

export interface TemplateStep {
  title: string;
  offsetDays: number;
  durationDays: number;
  time: string | null;
}

export interface Template {
  id: string;
  name: string;
  kind: ProjectKind;
  description: string;
  workdaysOnly: boolean;
  steps: TemplateStep[];
}

export interface PreviewStepItem {
  title: string;
  startDate: string;
  endDate: string;
  durationDays: number;
  time: string | null;
}

export interface TaskHistoryItem {
  at: string;
  event: string;
}

export type TaskStatus = "未开始" | "进行中" | "已提测" | "已发版" | "已关闭";

export interface TaskBranchRecord {
  branch: string;
  refBranch: string;
  repos: string[];
  createdAt: string;
  source: string;
}

export interface RecordTaskBranchInput {
  code: string;
  name?: string;
  branch: string;
  refBranch?: string;
  repos?: string[];
  tags?: string[];
  source?: string;
}

export interface TaskRecord {
  code: string;
  cardId: number | null;
  name: string;
  sprint: string;
  sprintStart: string;
  sprintEnd: string;
  startDate: string;
  releaseDate: string;
  planTestDate: string;
  status: TaskStatus;
  progress?: number;
  repos: string[];
  branch: string;
  branches?: TaskBranchRecord[];
  tags: string[];
  notes: string;
  folderName: string;
  createdAt: string;
  updatedAt: string;
  history: TaskHistoryItem[];
}

export interface TaskSyncItem {
  code: string;
  cardId?: number | null;
  name?: string;
  sprint?: string;
  sprintStart?: string;
  sprintEnd?: string;
  planTestDate?: string;
}

export interface TasksSyncResult {
  created: number;
  updated: number;
  tasks: TaskRecord[];
}

export interface TasksBatchReleaseResult {
  confirmed: number;
  confirmedCodes: string[];
  tasks: TaskRecord[];
}

export interface TaskWorkspaceDoc {
  key: string;
  label: string;
  category: string;
  relPath: string;
  absPath: string;
  dirAbsPath: string;
  uploadAbsPath: string;
  ext: string;
}

export type TaskSqlChangeType = "ddl" | "dml";

export interface CreateTaskSqlPairInput {
  code: string;
  sqlType: TaskSqlChangeType;
  scriptName?: string;
  tableName?: string;
  dialect?: string;
  forwardSql: string;
  rollbackSql: string;
  overwrite?: boolean;
}

export interface CreateTaskSqlPairResult {
  sqlType: TaskSqlChangeType;
  forwardRelPath: string;
  rollbackRelPath: string;
  forwardAbsPath: string;
  rollbackAbsPath: string;
  docs: TaskWorkspaceDoc[];
}

export interface CreateProjectTaskInput {
  projectId: string;
  parentRelPath?: string | null;
  code?: string;
  name: string;
  sprint?: string;
}

export interface WhoamiResult {
  user: {
    userErp?: string;
    erp?: string;
    name?: string;
    userName?: string;
    email?: string;
    org?: { name?: string; [k: string]: unknown };
    [k: string]: unknown;
  };
  realName: string;
  orgName?: string;
  erp?: string;
  email?: string;
  memberCount?: number;
  syncedAt?: string;
  capacity?: {
    userName?: string;
    isQualified?: boolean;
    startMonth?: string;
    month?: string;
    cardCount?: number;
    devWorkCoefficient?: number;
    personalDeliveryCapacity?: number;
    personalDeliveryCapacityStandard?: number;
    [k: string]: unknown;
  };
}

export interface LogEntry {
  id: string;
  ts: string;
  line: string;
}

export type NoteKind = "note" | "snippet";
export type NoteArea = "work" | "life";

export interface NoteItem {
  id: string;
  title: string;
  content: string;
  kind: NoteKind;
  area: NoteArea;
  language: string;
  color: string;
  tags: string[];
  pinned: boolean;
  copyCount: number;
  createdAt: string;
  updatedAt: string;
}

export type TransactionKind = "expense" | "income";

export interface FinanceTransaction {
  id: string;
  date: string;
  kind: TransactionKind;
  amount: number;
  category: string;
  account: string;
  note: string;
  createdAt: string;
}

export interface RecurringBill {
  id: string;
  name: string;
  amount: number;
  category: string;
  dueDay: number;
  account: string;
  note: string;
  active: boolean;
  lastRecordedMonth?: string | null;
}

export interface FinanceData {
  monthlyBudget: number;
  transactions: FinanceTransaction[];
  recurringBills: RecurringBill[];
}

export interface WeeklyReportSummary {
  key: string;
  title: string;
  updatedAt: string;
  preview: string;
  path: string;
}

export type WeeklyTaskFieldKey =
  | "code"
  | "name"
  | "progress"
  | "status"
  | "issue"
  | "needHelp"
  | "sprint"
  | "dates"
  | "repos"
  | "mdSummary";

export type WeeklyExportLayout = "table" | "list" | "plain";

export interface WeeklyTaskNote {
  issue: string;
  needHelp: boolean;
  helpDetail: string;
}

export interface WeeklyReportSections {
  includeHeader: boolean;
  includeCompletedTodos: boolean;
  includeNextPlan: boolean;
  includeSummaryIssue: boolean;
  includePomodoro: boolean;
}

export interface WeeklyExportPreset {
  id: string;
  name: string;
  fields: WeeklyTaskFieldKey[];
  layout: WeeklyExportLayout;
  sections: WeeklyReportSections;
  defaultIssue: string;
  defaultNeedHelp: string;
}

export interface WeeklyExportConfig {
  activePresetId: string;
  fields: WeeklyTaskFieldKey[];
  layout: WeeklyExportLayout;
  sections: WeeklyReportSections;
  defaultIssue: string;
  defaultNeedHelp: string;
  customPresets: WeeklyExportPreset[];
  taskNotesByReport: Record<string, Record<string, WeeklyTaskNote>>;
}

export interface PolicyKvEntry {
  on: boolean;
  key: string;
  value: string;
}

export type PolicyBodyType =
  | "none"
  | "form-data"
  | "urlencoded"
  | "raw"
  | "binary"
  | "graphql";

export type PolicyRawSubLabel = "Text" | "JSON" | "JavaScript" | "HTML" | "XML";

export interface PolicyHttpRequest {
  method: string;
  url: string;
  params: PolicyKvEntry[];
  headers: PolicyKvEntry[];
  bodyType: PolicyBodyType;
  rawBody: string;
  formData: PolicyKvEntry[];
  urlencoded: PolicyKvEntry[];
  binaryFilePath?: string | null;
  binaryBase64?: string | null;
  timeoutMs: number;
}

export interface PolicyHttpResponse {
  status: number;
  statusText: string;
  ok: boolean;
  elapsedMs: number;
  contentType: string;
  sizeBytes: number;
  headers: [string, string][];
  bodyText: string;
  isPdf: boolean;
  pdfSource: string;
  pdfBase64: string | null;
  pdfBytesLen: number;
  extractedPolicyNo: string | null;
}

export interface PolicyPreviewPresetDraft {
  method: string;
  url: string;
  params: PolicyKvEntry[];
  headers: PolicyKvEntry[];
  bodyType: PolicyBodyType;
  rawSubLabel: PolicyRawSubLabel;
  rawBody: string;
  formData: PolicyKvEntry[];
  urlencoded: PolicyKvEntry[];
  graphqlBody: string;
  filePrefix: string;
}

export interface PolicyPreviewState {
  preset: "guarantee" | "policy" | string;
  method: string;
  url: string;
  params: PolicyKvEntry[];
  headers: PolicyKvEntry[];
  bodyType: PolicyBodyType;
  rawSubLabel: PolicyRawSubLabel;
  rawBody: string;
  formData: PolicyKvEntry[];
  urlencoded: PolicyKvEntry[];
  graphqlBody: string;
  timeoutMs: number;
  filePrefix: string;
  autoDownload: boolean;
  autoSwitch: boolean;
  presetDrafts?: Record<string, PolicyPreviewPresetDraft>;
}

export interface PolicyPipelineState {
  baseUrl: string;
  policyNo: string;
  kind: string;
  jointBusinessCode: string;
  loginName: string;
  actionType: string;
  businessType: string;
  timeoutSec: number;
  enableStep1: boolean;
  enableStep2: boolean;
  enableStep3: boolean;
}

export interface PolicyHistoryItem {
  id: string;
  source: "preview" | "pipeline" | string;
  policyNo: string;
  kind: string;
  jointBusinessCode: string;
  url: string;
  savedAt: string;
  ok: boolean;
  note: string;
}

export interface PolicyToolsConfig {
  preview: PolicyPreviewState;
  pipeline: PolicyPipelineState;
  history: PolicyHistoryItem[];
}

export interface CnDayInfo {
  is_workday: boolean;
  day_type: "workday" | "in_lieu" | "holiday" | "weekend";
  label: string;
  weekday_str: string;
  holiday_name?: string;
}

export type ApiParamLocation = "query" | "body" | "path" | "header" | "form";
export type ApiParamValueType = "string" | "number" | "boolean" | "json" | "file";

export interface ApiParamSpec {
  key: string;
  location: ApiParamLocation | string;
  valueType: ApiParamValueType | string;
  value: string;
  sourceKey: string;
  enabled: boolean;
  required: boolean;
  description: string;
  linkedRule: string;
}

export interface ApiEndpointRule {
  key: string;
  group: "auth" | "hours" | "git_mr" | "flow" | "tags_files" | "wechat" | string;
  name: string;
  method: "GET" | "POST" | "PUT" | "DELETE" | "PATCH" | "WEB" | string;
  pathTemplate: string;
  description: string;
  queryParamsDoc: string;
  bodyParamsDoc: string;
  placeholders: string[];
  params: ApiParamSpec[];
}

export interface RepoTagRule {
  repoKeyword: string;
  tagName: string;
  tagId: number;
  exampleProject: string;
}

export interface StatusFlowStepRule {
  id: number;
  key: string;
  name: string;
  desc: string;
}

export interface ApiParamRules {
  connectCheckTimeoutMs: number;
  requestTimeoutSecs: number;
  uploadTimeoutSecs: number;
  maxRetries: number;
  keepAliveIntervalSecs: number;
  keepAliveMouseNudge?: boolean;
  keepAliveMouseNudgeIntervalSecs?: number;
  timeWork: number;
  maxDailyHours: number;
  dynamicPreferredHours: number;
  defaultRoleCode: number;
  defaultQaRoleCode: number;
  workItemTypeCode: number;
  skipSprintId: number;
  cardPageSize: number;
  declareStatus: number;
  defaultDeclareDesc: string;
  monthlyWorkdaysFactor: number;
  defaultMemberRate: number;
  defaultReviewerId: string;
  defaultReviewerName: string;
  approveScore: number;
  mergeStrategy: string;
  autoApproveKeyword: string;
  planTestDateField: string;
  statusFlowAction: string;
  checklistPassResult: number;
  planDateTriggerStatuses: number[];
  testAuditStatusId: number;
  uatVerifyStatusId: number;
  wechatSoapNamespace: string;
  wechatWebhookPrefix: string;
  builtinReviewers: Record<string, number>;
  memberRates: Record<string, number>;
  repoToTagMapping: RepoTagRule[];
  statusFlowSteps: StatusFlowStepRule[];
}

export interface MouseNudgeResult {
  nudged: boolean;
  skippedActive: boolean;
  idleSecs: number;
  detail: string;
}

export interface ApiConfig {
  scheme: "http" | "https" | string;
  ip: string;
  port: string;
  loginPath: string;
  spaceId: number;
  endpoints: ApiEndpointRule[];
  rules: ApiParamRules;
  updatedAt: string;
}

export interface ProbeResult {
  reachable: boolean;
  url: string;
  host: string;
  port: number;
  statusCode?: number | null;
  latencyMs: number;
  reasonKind: "ok" | "timeout" | "refused" | "offline" | "invalid_url" | "forced" | string;
  message: string;
}

export interface LoginWindowResult {
  opened: boolean;
  isHttp?: boolean;
  probe: ProbeResult;
}

export type WebhookFieldValueType = "text_rich" | "text" | "number" | "checkbox" | "date";
export type WebhookPayloadMode = "add_records" | "fields" | "raw_object";

export interface WebhookFieldMapping {
  fieldKey: string;
  label: string;
  sourceKey: string;
  valueType: WebhookFieldValueType | string;
  defaultValue: string;
}

export interface SmartsheetWebhookProfile {
  id: string;
  name: string;
  webhookUrl: string;
  shareUrl: string;
  payloadMode: WebhookPayloadMode | string;
  fields: WebhookFieldMapping[];
  createdAt: string;
}

export interface TencentDocPublishRecord {
  id: string;
  kind: "mcp_doc" | "mcp_tool" | "smartsheet_webhook" | string;
  title: string;
  sourceLabel: string;
  docUrl: string;
  fileId: string;
  status: "success" | "failed" | string;
  message: string;
  createdAt: string;
}

export interface TencentDocsConfig {
  mcpUrl: string;
  mcpToken: string;
  defaultParentId: string;
  preferredDocTool: string;
  docTitleArg: string;
  docContentArg: string;
  docParentArg: string;
  requestTimeoutSecs: number;
  webhooks: SmartsheetWebhookProfile[];
  history: TencentDocPublishRecord[];
}

export interface McpToolInfo {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export interface McpConnectionTestResult {
  ok: boolean;
  latencyMs: number;
  serverName: string;
  sessionId?: string | null;
  tools: McpToolInfo[];
  message: string;
}

export interface McpToolCallResult {
  record: TencentDocPublishRecord;
  rawResult: unknown;
}

export interface WebhookPushResult {
  record: TencentDocPublishRecord;
  pushedRows: number;
  rawResponses: unknown[];
}

export interface BackupRestoreResult {
  filesRestored: number;
  totalBytes: number;
  targetDir: string;
  safetyBackupPath?: string | null;
  message: string;
}

export interface AttendanceSoapConfig {
  pushEnabled: boolean;
  soapUrl: string;
  soapNamespace: string;
  sysId: string;
  sysIdPass: string;
  sysFlag: string;
  userType: "1" | "2" | string;
  userNum: string;
  autoPushOnMiss: boolean;
  lastAutoPushKey: string;
}

export type AttendanceTokenStatus = "unconfigured" | "valid" | "expired" | "offline" | string;

export interface AttendanceDayRecord {
  date: string;
  month: number;
  clock: string;
  clockIn: string;
  clockOut: string;
  isSupplement: boolean;
  isWorkday: boolean;
  dayType: string;
  dayLabel: string;
  weekdayStr: string;
  leaveType?: string | null;
  status:
    | "normal"
    | "supplement"
    | "missing"
    | "pending_off"
    | "pending_today"
    | "leave"
    | "rest"
    | "overtime"
    | "future"
    | "untracked"
    | string;
  anomalyReason: string;
  isTodayPendingOff: boolean;
}

export interface LeaveRecordItem {
  rawDate: string;
  startDate: string;
  endDate: string;
  leaveType: string;
  days: number;
}

export interface AttendanceYearSnapshot {
  jobNumber: number;
  year: number;
  fetchedAt: string;
  today: string;
  days: AttendanceDayRecord[];
  leaves: LeaveRecordItem[];
  pastMissDates: string[];
  currentMonthMissDates: string[];
  todayNeedsAttention: boolean;
  todayRecord?: AttendanceDayRecord | null;
  recentThreeDaysText: string;
}

export interface AttendanceConfig {
  enabled: boolean;
  apiUrl: string;
  loginUrl: string;
  jobNumber: number;
  xToken: string;
  tokenStatus: AttendanceTokenStatus;
  tokenUpdatedAt: string;
  heartbeatIntervalSecs: number;
  lastHeartbeatAt: string;
  autoRemindEnabled: boolean;
  eveningRemindTime: string;
  workStartTime?: string;
  workEndTime?: string;
  overtimeHourlyRate?: number;
  overtimeCalcMode?: "after_end_net" | "after_end_raw" | "span_excess" | string;
  soap: AttendanceSoapConfig;
  cachedSnapshot?: AttendanceYearSnapshot | null;
}

export interface AttendanceMonthOvertimeSummary {
  month: number;
  workdayOvertimeHours: number;
  weekendOvertimeHours: number;
  totalOvertimeHours: number;
  overtimeDays: number;
  overtimePay: number;
}

export interface AttendanceYearOvertimeSummary {
  year: number;
  jobNumber: number;
  savedAt: string;
  fileName: string;
  filePath: string;
  clockedDays: number;
  workdayOvertimeDays: number;
  weekendOvertimeDays: number;
  overtimeDays: number;
  workdayOvertimeHours: number;
  weekendOvertimeHours: number;
  totalOvertimeHours: number;
  overtimePay: number;
  missDays: number;
  leaveDays: number;
  monthly: AttendanceMonthOvertimeSummary[];
}

export interface AttendanceHistorySummary {
  archiveDir: string;
  jobNumber: number;
  workStartTime: string;
  workEndTime: string;
  overtimeHourlyRate: number;
  overtimeCalcMode: string;
  years: AttendanceYearOvertimeSummary[];
  cumulativeOvertimeDays: number;
  cumulativeWorkdayHours: number;
  cumulativeWeekendHours: number;
  cumulativeOvertimeHours: number;
  cumulativeOvertimePay: number;
}

export interface AttendanceHistorySyncResult {
  syncedYears: number[];
  skippedEmptyYears: number[];
  failedYears: string[];
  summary: AttendanceHistorySummary;
}

export interface AttendancePushResult {
  ok: boolean;
  responseSnippet: string;
  message: string;
  sentContent: string;
}

export interface AttendanceMissAlertEvent {
  kind: "past_miss" | "evening_miss" | string;
  dates: string[];
  message: string;
}

export interface DevopsSessionExpiredEvent {
  reason: string;
  message: string;
  userName?: string;
  expiredAt: string;
}

export type WorkspaceMode = "personal" | "generic" | "company";

export interface CustomWorkspaceLink {
  id: string;
  label: string;
  url: string;
  description?: string;
  group?: string;
}

export interface WorkspaceProfile {
  id: string;
  name: string;
  companyName: string;
  description: string;
  mode: WorkspaceMode;
  icon: string;
  color: string;
  enabledPlugins: string[];
  navGroupTitle: string;
  customLinks: CustomWorkspaceLink[];
  workStartTime: string;
  workEndTime: string;
  rdRatioTarget: number;
  builtin: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface WorkspaceRegistryState {
  schemaVersion: number;
  activeWorkspaceId: string;
  profiles: WorkspaceProfile[];
}

export interface InstalledExternalPack {
  id: string;
  name: string;
  version: string;
  description: string;
  packType: string;
  filePath: string;
  valid: boolean;
  error?: string | null;
  url?: string | null;
  command?: string | null;
  entry?: string | null;
}

export type FocusDomain = "work" | "life" | "self_care";
export type FocusMode = "focus" | "short_break" | "long_break";
export type AmbientSoundKind = "off" | "rain" | "cafe" | "wind" | "white";

export interface FocusSession {
  id: string;
  date: string;
  startedAt: string;
  endedAt: string;
  plannedMins: number;
  actualMins: number;
  mode: FocusMode | string;
  domain: FocusDomain;
  title: string;
  todoId?: string | null;
  taskCode?: string | null;
  note: string;
  completed: boolean;
  workspaceId?: string | null;
  createdAt?: string;
}

export interface FocusDailyBucket {
  date: string;
  focusMins: number;
  workMins: number;
  lifeMins: number;
  selfCareMins: number;
  count: number;
}

export interface FocusTopTask {
  title: string;
  domain: FocusDomain;
  taskCode?: string | null;
  totalMins: number;
  count: number;
}

export interface FocusStatsSummary {
  today: string;
  todayFocusMins: number;
  todayWorkMins: number;
  todayLifeMins: number;
  todaySelfCareMins: number;
  todayCompletedCount: number;
  weekFocusMins: number;
  weekCompletedCount: number;
  totalFocusMins: number;
  totalCompletedCount: number;
  streakDays: number;
  daily7d: FocusDailyBucket[];
  topTasks: FocusTopTask[];
}

export interface FocusStudioData {
  sessions: FocusSession[];
  stats: FocusStatsSummary;
}

export interface TimelineEvent {
  id: string;
  date: string;
  startTime: string;
  endTime: string;
  durationMins: number;
  domain: FocusDomain;
  source: string;
  title: string;
  detail: string;
  refId?: string | null;
  tags: string[];
  completed: boolean;
  editable: boolean;
  workspaceId?: string | null;
  createdAt?: string;
}

export interface DailySummaryMetrics {
  totalTrackedMins: number;
  workMins: number;
  lifeMins: number;
  selfCareMins: number;
  workSharePct: number;
  lifeSharePct: number;
  selfCareSharePct: number;
  pomodoroCount: number;
  pomodoroMins: number;
  manualBlockCount: number;
  todosDone: number;
  todosTotal: number;
  workTodosDone: number;
  lifeTodosDone: number;
  habitsDone: number;
  habitsTotal: number;
  hasJournal: boolean;
}

export interface DailySummaryPayload {
  date: string;
  events: TimelineEvent[];
  metrics: DailySummaryMetrics;
  workReportMd: string;
  fullReviewMd: string;
}

export interface SelfCareConfig {
  waterGoalMl: number;
  cupSizeMl: number;
  eyeRestGoal: number;
}

export interface SelfCareResetEntry {
  id: string;
  time: string;
  kind: "eye" | "stretch" | "breathe" | "walk" | string;
  title: string;
  mins: number;
}

export interface SelfCareDayLog {
  date: string;
  waterMl: number;
  waterCups: number;
  waterEvents: string[];
  eyeRestCount: number;
  stretchCount: number;
  breathingMins: number;
  breathingCount: number;
  walkCount: number;
  energyLevel: number;
  moodTag: string;
  resetLog: SelfCareResetEntry[];
}

export interface MaintenanceItem {
  id: string;
  name: string;
  category: string;
  cycleDays: number;
  lastDoneDate: string;
  nextDueDate: string;
  note: string;
  cost?: number | null;
  history: string[];
  createdAt?: string;
  updatedAt?: string;
}

export interface SelfCareOverviewPayload {
  today: string;
  config: SelfCareConfig;
  todayLog: SelfCareDayLog;
  recent7d: SelfCareDayLog[];
  maintenance: MaintenanceItem[];
  overdueMaintenanceCount: number;
  dueSoonMaintenanceCount: number;
}

export interface ConnectorField {
  key: string;
  label: string;
  defaultValue: string;
  placeholder: string;
  secret: boolean;
  multiline: boolean;
}

export interface ConnectorHeader {
  key: string;
  value: string;
}

export interface ConnectorDefinition {
  id: string;
  name: string;
  category: string;
  description: string;
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE" | string;
  url: string;
  authType: "none" | "bearer" | "api_key_header" | "basic" | string;
  authHeader: string;
  authToken: string;
  headers: ConnectorHeader[];
  bodyTemplate: string;
  responseExtractPath: string;
  itemTitleField: string;
  itemSubtitleField: string;
  itemUrlField: string;
  fields: ConnectorField[];
  timeoutSecs: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface ConnectorsStatePayload {
  workspaceId: string;
  connectors: ConnectorDefinition[];
  presets: ConnectorDefinition[];
}

export interface ExtractedConnectorItem {
  title: string;
  subtitle: string;
  url: string;
  raw: unknown;
}

export interface ConnectorExecutionResult {
  ok: boolean;
  status: number;
  latencyMs: number;
  resolvedUrl: string;
  rawBody: string;
  prettyJson?: string | null;
  extractedJson?: string | null;
  extractedItems: ExtractedConnectorItem[];
  error?: string | null;
}

export interface ExternalScriptRunResult {
  ok: boolean;
  exitCode: number;
  durationMs: number;
  stdout: string;
  stderr: string;
  parsedJson?: unknown;
  error?: string | null;
}

export interface ReleaseUpdateInfo {
  currentVersion: string;
  latestVersion: string;
  hasUpdate: boolean;
  releaseUrl: string;
  downloadUrl?: string | null;
  assetName?: string | null;
  platformOs?: string;
  platformArch?: string;
  publishedAt: string;
  notes: string;
}
