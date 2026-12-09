import type { components } from "@/openapi/generated";

export type Lead = components["schemas"]["LeadResponse"] & {
  preferredBatchId?: string | null;
  preferredBatchDate?: string | null;
  dateFlexibilityDays?: number;
  activeBookingId?: string | null;
  activeBookingRef?: string | null;
  activeBookingStatus?: string | null;
};
export type LeadCreatePayload = components["schemas"]["LeadCreateRequest"];
export type LeadUpdatePayload = components["schemas"]["LeadUpdateRequest"] & {
  preferredBatchId?: string;
  clearPreferredBatch?: boolean;
  dateFlexibilityDays?: number;
};
export type LeadStatusPayload = components["schemas"]["LeadStatusRequest"];
export type LeadActivity = components["schemas"]["LeadActivityResponse"];
export type TripCopy = {
  coverImageUrl?: string | null;
  metaTitle?: string | null;
  metaDescription?: string | null;
  contentBrief?: string | null;
};

export type Trip = components["schemas"]["TripResponse"] & TripCopy;
export type TripDetail = components["schemas"]["TripDetailResponse"] & TripCopy;

export type TrekReview = {
  id: string;
  tripId: string;
  tripName?: string | null;
  bookingId?: string | null;
  guestName: string;
  rating: number;
  body?: string | null;
  status: "PENDING" | "PUBLISHED" | "HIDDEN";
  createdAt?: string;
};

export type TrekFaq = {
  id: string;
  tripId: string;
  tripName?: string | null;
  question: string;
  answer: string;
  published: boolean;
  createdAt?: string;
};

export type TrekHighlight = {
  id: string;
  tripId: string;
  tripName?: string | null;
  label: string;
  kind: "SUMMARY" | "CHIP";
  sortOrder: number;
  onCard: boolean;
  published: boolean;
  createdAt?: string;
};

export type TrekTag = {
  id: string;
  tripId: string;
  tripName?: string | null;
  label: string;
  kind: "TERRAIN" | "SEASON";
  onCard: boolean;
  createdAt?: string;
};

export type TrekWaypoint = {
  id: string;
  tripId: string;
  tripName?: string | null;
  name: string;
  kind: "START" | "CAMP" | "SUMMIT" | "PASS" | "END";
  latitude: number;
  longitude: number;
  altitudeM?: number | null;
  dayNumber?: number | null;
  sortOrder: number;
  createdAt?: string;
};
export type TripCreatePayload = components["schemas"]["TripCreateRequest"];
export type TripUpdatePayload = components["schemas"]["TripUpdateRequest"];
export type Batch = components["schemas"]["BatchResponse"] & {
  minCapacity?: number;
  baseCamp?: string | null;
  permitStatus?: "NOT_STARTED" | "APPLIED" | "APPROVED" | "NOT_REQUIRED";
  hotelStatus?: "NOT_ARRANGED" | "PENDING" | "CONFIRMED";
  transportStatus?: "NOT_ARRANGED" | "PENDING" | "CONFIRMED";
  briefingStatus?: "PENDING" | "SENT" | "COMPLETED";
};
export type BatchCreatePayload = components["schemas"]["BatchCreateRequest"];
export type BatchUpdatePayload = components["schemas"]["BatchUpdateRequest"] & {
  status?: "OPEN" | "CLOSED" | "CANCELLED" | "READY_FOR_DEPARTURE" | "IN_PROGRESS" | "COMPLETED";
};

/** Calendar / dashboard departure row (from GET /api/batches/upcoming). */
export type UpcomingBatch = {
  id: string;
  tripId: string;
  tripName: string;
  tripCategory?: string;
  departureDate: string;
  maxCapacity: number;
  seatsBooked: number;
  available: number;
  fillPercent: number;
  capacityColor?: string;
  guideName?: string | null;
  status: string;
  transportPlan?: string | null;
  minCapacity?: number;
  baseCamp?: string | null;
  permitStatus?: string;
  hotelStatus?: string;
  transportStatus?: string;
  briefingStatus?: string;
  matchedLeadCount?: number;
  matchedLeadSeats?: number;
  waitlistCount?: number;
  waitlistSeats?: number;
};
/**
 * Guides are the `category = GUIDE` slice of the vendor catalogue. The
 * standalone `/api/guides` endpoints were retired when vendors landed
 * (Module 2), but the trips page still called them, so the guides panel and
 * the batch guide-assignment dropdown were 404ing at runtime. These aliases
 * point the client at the real vendor routes.
 */
export type Guide = components["schemas"]["VendorResponse"];
export type GuideCreatePayload = components["schemas"]["VendorCreateRequest"];
export type GuideUpdatePayload = components["schemas"]["VendorUpdateRequest"];
export type Booking = components["schemas"]["BookingResponse"];
export type BookingCreatePayload = components["schemas"]["BookingCreateRequest"];
export type BookingStatusPayload = components["schemas"]["BookingStatusRequest"];
export type Payment = components["schemas"]["PaymentResponse"];
export type PaymentCreatePayload = components["schemas"]["PaymentCreateRequest"];
export type PaymentStatusPayload = components["schemas"]["PaymentStatusRequest"];
export type PaymentSummary = components["schemas"]["PaymentSummaryResponse"];
export type OpsHandoff = components["schemas"]["OperationsHandoffResponse"];

export type TravellerDocument = {
  id: string;
  travellerId?: string;
  bookingId?: string;
  docType: "ID_PROOF" | "MEDICAL_CERT" | "TRIP_PHOTO" | "CONSENT_FORM";
  mimeType?: string | null;
  sizeBytes?: number | null;
  createdAt?: string | null;
};

export type FieldIncident = {
  id: string;
  bookingId: string;
  bookingRef?: string | null;
  customerName?: string | null;
  tripId?: string | null;
  tripName?: string | null;
  batchId?: string | null;
  departureDate?: string | null;
  kind: "MEDICAL" | "WEATHER" | "ALTITUDE" | "OTHER";
  summary: string;
  occurredOn: string;
  status: "OPEN" | "RESOLVED";
  resolution?: string | null;
  reportedByName?: string | null;
  createdAt?: string | null;
  resolvedAt?: string | null;
};
export type OpsArrangementsPayload = components["schemas"]["OpsArrangementsRequest"];
export type OpsNotePayload = components["schemas"]["OpsNoteRequest"];
export type LoginResponse = components["schemas"]["AuthResponse"];
export type Task = components["schemas"]["TaskResponse"];
export type NotificationItem = components["schemas"]["NotificationResponse"];
export type CustomerListItem = components["schemas"]["CustomerListResponse"];
export type CustomerDetail = components["schemas"]["CustomerDetailResponse"];
export type CustomerTripRow = components["schemas"]["TripRow"];
export type CustomerUpdatePayload = components["schemas"]["CustomerUpdateRequest"];
export type DashboardSummary = components["schemas"]["DashboardSummaryResponse"];
export type DashboardPerformance = components["schemas"]["PerformanceResponse"];

/** Sales team on-time follow-up / lead hygiene desk (managers + self-scoped sales). */
export type LeadHygieneOwner = {
  ownerId: string;
  fullName: string;
  email: string;
  openLeads: number;
  openTasks: number;
  overdueTasks: number;
  slaBreachedOpen: number;
  firstCallPending: number;
  firstCallOverdue: number;
  hotUncalled: number;
  quietLeads24h: number;
  callsLoggedToday: number;
  completedOnTimeToday: number;
  completedLateToday: number;
  avgMinutesToFirstContact?: number | null;
  onTimePct: number;
};
export type LeadHygieneAttention = {
  leadId: string;
  customerName?: string | null;
  phone?: string | null;
  status?: string | null;
  source?: string | null;
  ownerId?: string | null;
  ownerName?: string | null;
  heat?: string | null;
  lastContactedAt?: string | null;
  callCount?: number;
  nextTaskType?: string | null;
  nextTaskStatus?: string | null;
  dueAt?: string | null;
  slaDeadline?: string | null;
  escalatedAt?: string | null;
  reason?: string | null;
};
export type LeadHygieneUpdate = {
  at?: string | null;
  kind?: string | null;
  leadId?: string | null;
  customerName?: string | null;
  actorId?: string | null;
  actorName?: string | null;
  summary?: string | null;
};
export type LeadHygiene = {
  scope: string;
  asOf?: string | null;
  totals: {
    openTasks: number;
    overdueTasks: number;
    slaBreachedOpen: number;
    firstCallPending: number;
    firstCallOverdue: number;
    hotUncalled: number;
    quietLeads24h: number;
    callsLoggedToday: number;
    completedOnTimeToday: number;
    completedLateToday: number;
  };
  owners: LeadHygieneOwner[];
  attention: LeadHygieneAttention[];
  feed: LeadHygieneUpdate[];
};

export type WorkQueueBucket = "FIRST_CALL_LATE" | "FIRST_CALL" | "OVERDUE" | "DUE_TODAY" | "NO_NEXT_STEP";
export type WorkQueueItem = {
  leadId: string;
  customerName: string;
  mobileNumber?: string | null;
  status: string;
  heat?: string | null;
  source?: string | null;
  destination?: string | null;
  ownerId?: string | null;
  ownerName?: string | null;
  createdAt: string;
  lastContactedAt?: string | null;
  callCount: number;
  dueAt?: string | null;
  followUpNotes?: string | null;
  travelDate?: string | null;
  numPersons?: number | null;
  bucket: WorkQueueBucket;
};
export type WorkQueue = {
  scope: "SELF" | "TEAM" | "OWNER" | "UNASSIGNED";
  asOf: string;
  counts: {
    firstCallLate: number;
    firstCall: number;
    overdue: number;
    dueToday: number;
    noNextStep: number;
    total: number;
  };
  items: WorkQueueItem[];
};

export type LeadJourneyRep = {
  ownerId?: string | null;
  fullName: string;
  created: number;
  contacted: number;
  qualified: number;
  quoted: number;
  booked: number;
  lost: number;
  medianFirstContactMinutes?: number | null;
  within60Min: number;
  openNow: number;
  noNextStepNow: number;
  idle7dNow: number;
};
export type LeadJourney = {
  scope: "SELF" | "TEAM" | "OWNER";
  ownerId?: string | null;
  from: string;
  to: string;
  granularity: "day" | "week";
  asOf: string;
  funnel: {
    created: number;
    contacted: number;
    qualified: number;
    quoted: number;
    booked: number;
    lost: number;
    stillOpen: number;
  };
  speed: {
    medianMinutes?: number | null;
    p90Minutes?: number | null;
    contacted: number;
    within15Min: number;
    within60Min: number;
    neverContacted: number;
  };
  reps: LeadJourneyRep[];
  sources: { source: string; created: number; contacted: number; qualified: number; booked: number; lost: number }[];
  lostReasons: { reason: string; count: number }[];
  trend: { date: string; created: number; calls: number; qualified: number; booked: number; lost: number }[];
  atRisk: {
    leadId: string;
    customerName: string;
    status: string;
    source?: string | null;
    ownerId?: string | null;
    ownerName?: string | null;
    lastTouchAt: string;
    idleDays: number;
    followUpAt?: string | null;
    reason: string;
  }[];
};

/** Company teams salary (finance pays; employee dashboard reads /me). */
export type TeamsSalaryLine = {
  id?: string | null;
  userId: string;
  fullName: string;
  email?: string | null;
  role?: string | null;
  periodMonth: string;
  basicPay: number;
  allowances: number;
  deductions: number;
  netPay: number;
  status: string;
  workingDays: number;
  presentDays: number;
  halfDays: number;
  leaveDays: number;
  absentDays: number;
  workedMinutes: number;
  overtimeMinutes: number;
  workedHoursLabel: string;
  overtimeHoursLabel: string;
  monthlySalaryDefault?: number | null;
  paidAt?: string | null;
  paymentRef?: string | null;
  expenseId?: string | null;
  notes?: string | null;
};
export type TeamsSalaryDay = {
  workDate: string;
  status: string;
  workedMinutes: number;
  overtimeMinutes: number;
  workedHoursLabel: string;
  checkInAt?: string | null;
  checkOutAt?: string | null;
};
export type TeamsSalaryMonth = {
  month: string;
  totals: {
    headcount: number;
    paidCount: number;
    draftCount: number;
    totalNet: number;
    paidNet: number;
    totalWorkedMinutes: number;
    totalWorkedHoursLabel: string;
  };
  lines: TeamsSalaryLine[];
  byRole?: Record<string, number>;
  message?: string | null;
};
export type TargetRow = components["schemas"]["TargetDto"];
export type TargetsList = components["schemas"]["TargetListResponse"];
export type TargetsProgress = components["schemas"]["TargetProgressResponse"];
export type TargetUpsertPayload = Omit<
  components["schemas"]["TargetUpsertRequest"],
  "userId"
> & { userId?: string | null };
export type SalesUser = { id: string; fullName: string; email: string };

export type PipelineStage = {
  id: string;
  key: string;
  label: string;
  sortOrder: number;
  probabilityWeight: number;
  entryCondition?: string | null;
  active: boolean;
};

export type Opportunity = {
  id: string;
  leadId: string;
  accountId?: string | null;
  stageKey: string;
  stageLabel: string;
  probabilityWeight: number;
  ownerId: string;
  expectedValue: number;
  expectedDate: string;
  status: "OPEN" | "WON" | "LOST";
  stageMovedAt?: string;
  closedAt?: string | null;
  closingNote?: string | null;
  closedBy?: string | null;
  createdAt?: string;
  updatedAt?: string;
};

export type OpportunityListParams = {
  leadId?: string;
  ownerId?: string;
  stage?: string;
  status?: "OPEN" | "WON" | "LOST";
  from?: string;
  to?: string;
};

export type OpportunityCreatePayload = {
  leadId: string;
  stageKey?: string;
  expectedValue: number;
  expectedDate: string;
};

export type RevenueForecast = {
  from: string;
  to: string;
  expected: number;
  best: number;
  won: number;
  openCount: number;
  byStage: {
    stageKey: string;
    stageLabel: string;
    probabilityWeight: number;
    count: number;
    expected: number;
    best: number;
  }[];
  byMonth: { month: string; expected: number; best: number; won: number }[];
};

export type ForecastReport = {
  scope: string;
  from: string;
  to: string;
  months: {
    month: string;
    openCount: number;
    expected: number;
    best: number;
    wonCount: number;
    won: number;
  }[];
  owners: {
    ownerId: string;
    fullName: string;
    openCount: number;
    openValue: number;
    expected: number;
    wonCount: number;
    won: number;
    expectedSharePct: number;
  }[];
  stageMix: {
    stageKey: string;
    label: string;
    probabilityWeight: number;
    openCount: number;
    openValue: number;
    expected: number;
    expectedSharePct: number;
  }[];
  totals: {
    openInWindow: number;
    openOutsideWindow: number;
    openValue: number;
    expected: number;
    best: number;
    wonCount: number;
    won: number;
    pipelineCoveragePct: number;
  };
};

export type PipelineReport = {
  staleAfterDays?: number | null;
  stages: {
    stageKey: string;
    label: string;
    openCount: number;
    avgDaysInStage?: number | null;
    staleOpenDeals: number;
    winRatePct: number;
  }[];
  totals: {
    openCount: number;
    weightedValue: number;
    wonValue: number;
    lostCount: number;
    staleOpenDeals: number;
    winRatePct: number;
    openOutsideWindow: number;
  };
};

export type TeamUser = {
  id: string;
  email: string;
  fullName: string;
  role: "SALES" | "OPS" | "MANAGER" | "ADMIN" | "CEO" | "FINANCE" | "TRANSPORT" | "VENDOR";
  phone?: string | null;
  active: boolean;
  createdAt?: string;
  vendorId?: string | null;
  vendorName?: string | null;
  vendorCategory?: string | null;
  reportsTo?: string | null;
  reportsToName?: string | null;
};

export type FinanceOverview = {
  collectedRevenue: number;
  outstandingReceivables: number;
  overdueAmount: number;
  refundedAmount: number;
  bookingPipeline: number;
  totalExpenses: number;
  netPosition: number;
  collectionRatePct: number;
  completedPaymentCount: number;
  overduePaymentCount: number;
  confirmedBookingCount: number;
  monthlySeries: { month: string; collected: number; expenses: number; outstanding: number }[];
  revenueByTrip: { name: string; amount: number; count: number }[];
  expensesByCategory: { name: string; amount: number; count: number }[];
  paymentsByStatus: { status: string; amount: number; count: number }[];
};

export type FinancePnL = {
  from: string;
  to: string;
  revenue: number;
  expenses: number;
  grossProfit: number;
  marginPct: number;
  expenseLines: { name: string; amount: number; count: number }[];
  revenueByTrip: { name: string; amount: number; count: number }[];
};

export type FinanceExpense = {
  id: string;
  category: string;
  title: string;
  amount: number;
  expenseDate: string;
  tripId?: string | null;
  tripName?: string | null;
  vendorName?: string | null;
  paymentMethod: string;
  status: string;
  notes?: string | null;
  recordedBy?: string | null;
  createdAt?: string;
};

export type FinanceExpenseCreatePayload = {
  category: string;
  title: string;
  amount: number;
  expenseDate: string;
  tripId?: string;
  vendorName?: string;
  paymentMethod?: string;
  status?: string;
  notes?: string;
};

export type FinanceAging = {
  current: number;
  days1to30: number;
  days31to60: number;
  days61to90: number;
  days90plus: number;
  totalOutstanding: number;
  lines: {
    bookingRef: string;
    amountType: string;
    amount: number;
    dueDate?: string | null;
    daysPastDue: number;
    bucket: string;
    status: string;
  }[];
};

export type FinanceCashflow = {
  from: string;
  to: string;
  totalInflow: number;
  totalOutflow: number;
  netCash: number;
  daily: { date: string; inflow: number; outflow: number; net: number }[];
};

export type FinanceTax = {
  from: string;
  to: string;
  taxableRevenue: number;
  outputGst: number;
  estimatedInputCredit: number;
  netGstPayable: number;
  gstRatePct: number;
  taxableByTrip: { name: string; amount: number; count: number }[];
};

export type FinanceTripPnL = {
  trips: {
    tripId: string;
    tripName: string;
    bookingCount: number;
    revenue: number;
    expenses: number;
    payouts: number;
    profit: number;
    marginPct: number;
  }[];
};

export type FinanceInvoiceLine = {
  id?: string;
  lineNo?: number;
  description: string;
  hsnSac: string;
  quantity: number;
  unit: string;
  rate: number;
  taxableAmount?: number;
  gstRate: number;
};

export type FinanceInvoice = {
  id: string;
  invoiceNo: string;
  bookingId?: string | null;
  customerName: string;
  customerEmail?: string | null;
  customerWhatsapp?: string | null;
  customerPhone?: string | null;
  customerGstin?: string | null;
  customerAddress?: string | null;
  customerState?: string | null;
  customerStateCode?: string | null;
  placeOfSupply?: string | null;
  placeOfSupplyCode?: string | null;
  sellerLegalName?: string | null;
  sellerTradeName?: string | null;
  sellerGstin?: string | null;
  sellerAddress?: string | null;
  sellerState?: string | null;
  sellerStateCode?: string | null;
  sellerPhone?: string | null;
  sellerEmail?: string | null;
  sellerBankName?: string | null;
  sellerBankAccount?: string | null;
  sellerBankIfsc?: string | null;
  issueDate: string;
  dueDate: string;
  invoiceType?: string;
  supplyType?: string;
  reverseCharge?: boolean;
  sacCode?: string;
  subtotal: number;
  cgstRate?: number;
  sgstRate?: number;
  igstRate?: number;
  cgstAmount?: number;
  sgstAmount?: number;
  igstAmount?: number;
  taxAmount: number;
  totalAmount: number;
  amountInWords?: string | null;
  currency: string;
  status: string;
  notes?: string | null;
  declaration?: string | null;
  whatsappDeliveryStatus?: string;
  whatsappQueuedAt?: string | null;
  whatsappSentAt?: string | null;
  whatsappLastError?: string | null;
  lines?: FinanceInvoiceLine[];
  createdAt?: string;
};

export type FinanceInvoiceCreatePayload = {
  bookingId?: string;
  customerName: string;
  customerEmail?: string;
  customerWhatsapp: string;
  customerPhone?: string;
  customerGstin?: string;
  customerAddress?: string;
  customerState?: string;
  customerStateCode?: string;
  placeOfSupply?: string;
  placeOfSupplyCode?: string;
  issueDate: string;
  dueDate: string;
  invoiceType?: string;
  supplyType?: string;
  reverseCharge?: boolean;
  sacCode?: string;
  status?: string;
  notes?: string;
  declaration?: string;
  queueWhatsapp?: boolean;
  lines: {
    description: string;
    hsnSac?: string;
    quantity: number;
    unit?: string;
    rate: number;
    gstRate?: number;
  }[];
};

export type FinancePayout = {
  id: string;
  vendorName: string;
  category: string;
  tripId?: string | null;
  tripName?: string | null;
  amount: number;
  payoutDate: string;
  dueDate?: string | null;
  paymentMethod: string;
  status: string;
  referenceNo?: string | null;
  notes?: string | null;
  createdAt?: string;
};

export type FinancePayoutCreatePayload = {
  vendorName: string;
  category: string;
  tripId?: string;
  amount: number;
  payoutDate: string;
  dueDate?: string;
  paymentMethod?: string;
  status?: string;
  referenceNo?: string;
  notes?: string;
};

export type FinanceBudget = {
  periodMonth: string;
  lines: {
    category: string;
    budgetAmount: number;
    actualAmount: number;
    variance: number;
    usedPct: number;
  }[];
  totalBudget: number;
  totalActual: number;
  variance: number;
};

export type TeamUserCreatePayload = {
  email: string;
  fullName: string;
  role: TeamUser["role"];
  phone?: string;
  password: string;
  vendorId?: string;
  reportsTo?: string | null;
};

export type TeamUserUpdatePayload = {
  fullName?: string;
  role?: TeamUser["role"];
  phone?: string | null;
  active?: boolean;
  password?: string;
  vendorId?: string | null;
  reportsTo?: string | null;
  clearReportsTo?: boolean;
};

export type InboxThread = {
  id: string;
  subjectType: "LEAD" | "CUSTOMER" | "BOOKING";
  subjectId: string;
  channel: "WHATSAPP" | "EMAIL" | "SMS";
  customerMobile?: string | null;
  customerName?: string | null;
  status: "OPEN" | "PENDING" | "CLOSED";
  unreadCount: number;
  assignedTo?: string | null;
  lastMessageAt?: string | null;
  lastDirection?: string | null;
  lastPreview?: string | null;
  serviceWindowExpiresAt?: string | null;
  templateSendAllowed?: boolean;
};

export type InboxPage = {
  content: InboxThread[];
  totalElements: number;
  totalPages: number;
  number: number;
  size: number;
};

export type InboxListParams = {
  assignedTo?: string;
  status?: string;
  channel?: string;
  unreadOnly?: boolean;
  search?: string;
  page?: number;
  size?: number;
};

export type TimelineEntry = {
  seq?: number;
  subjectType?: string;
  subjectId?: string;
  direction?: "INBOUND" | "OUTBOUND" | "SYSTEM";
  channel?: string;
  kind?: string;
  templateCode?: string | null;
  summary?: string | null;
  body?: string | null;
  provider?: string | null;
  customerMobile?: string | null;
  createdAt?: string;
};

// ---- Module 2 reports ----------------------------------------------------
export type SeasonValue = "SPRING" | "MONSOON" | "AUTUMN" | "WINTER";

export type ReportFilterParams = {
  consultantId?: string;
  tripId?: string;
  from?: string;
  to?: string;
  season?: SeasonValue;
  source?: string;
};

export type SalesFunnelData = components["schemas"]["SalesFunnelResponse"];
export type TripPerformanceData = components["schemas"]["TripPerformanceResponse"];
export type TeamPerformanceData = components["schemas"]["TeamPerformanceResponse"];
export type OperationsReadinessData = components["schemas"]["OperationsReadinessResponse"];
export type CustomerInsightsData = components["schemas"]["CustomerInsightsResponse"];
export type AuditSearchData = components["schemas"]["AuditSearchResponse"];

export type AuditSearchParams = {
  q?: string;
  entity?: string;
  actorId?: string;
  from?: string;
  to?: string;
  page?: number;
  size?: number;
};

export type NotificationFeed = {
  items: NotificationItem[];
  unread: number;
};

export type TaskListParams = {
  leadId?: string;
  status?: string;
};

/** Task row as the desk returns it (generated schema predates manager-assigned tasks). */
export type TeamTask = Task & {
  title?: string | null;
  priority?: "LOW" | "NORMAL" | "HIGH" | null;
  createdBy?: string | null;
  createdByName?: string | null;
  completedBy?: string | null;
  completedByName?: string | null;
  completionNotes?: string | null;
  assignmentId?: string | null;
  teamTotal?: number | null;
  teamDone?: number | null;
};

export type TaskDeskParams = {
  scope?: "open" | "done";
  assigneeId?: string;
  source?: "all" | "manager" | "system";
  days?: number;
  limit?: number;
};

export type TaskCreatePayload = {
  title: string;
  notes?: string;
  dueAt: string;
  priority?: "LOW" | "NORMAL" | "HIGH";
  leadId?: string | null;
  assigneeId?: string | null;
  assignToTeam?: boolean;
};

export type TeamBoardRep = {
  userId: string;
  fullName: string;
  openLeads: number;
  followUpsOverdue: number;
  followUpsToday: number;
  followUpsUpcoming: number;
  unscheduledLeads: number;
  oldestOverdueAt?: string | null;
  followUpsDone: number;
  followUpsMoved: number;
  callsLogged: number;
  callsConnected: number;
  tasksOpen: number;
  tasksOverdue: number;
  managerTasksOpen: number;
  tasksDone: number;
  lastActivityAt?: string | null;
};

export type TeamBoard = {
  day: string;
  generatedAt: string;
  reps: TeamBoardRep[];
  unassignedLeads: number;
  /** Queue on leads with no active sales owner, so the board adds up to the call queue. */
  otherOwners?: TeamBoardRep | null;
};

export type WorkLedgerKind = "CALL" | "FOLLOWUP_DONE" | "FOLLOWUP_SET" | "TASK_DONE" | "TASK_ASSIGNED";

export type WorkLedgerEntry = {
  at: string;
  actorId?: string | null;
  actorName?: string | null;
  kind: WorkLedgerKind;
  leadId?: string | null;
  leadName?: string | null;
  detail?: string | null;
  extra?: string | null;
  notes?: string | null;
};

export type LeadPage = {
  content: Lead[];
  totalElements: number;
  totalPages: number;
  number: number;
};

export type LeadListParams = {
  status?: string;
  source?: string;
  heat?: string;
  tripId?: string;
  from?: string;
  to?: string;
  travelFrom?: string;
  travelTo?: string;
  ownerId?: string;
  search?: string;
  page?: number;
  size?: number;
};

export type EmailCampaignSummary = {
  id: string;
  name: string;
  templateCode: string;
  deliveryMode: "ZAPIER" | "INLINE";
  status: "QUEUED" | "RUNNING" | "COMPLETED" | "CANCELLED";
  totalRecipients: number;
  sentCount: number;
  failedCount: number;
  skippedCount: number;
  createdAt: string;
};

export type WhatsAppCampaignSummary = {
  id: string;
  name: string;
  templateCode: string;
  deliveryMode: "ZAPIER" | "INLINE";
  status: "QUEUED" | "RUNNING" | "COMPLETED" | "CANCELLED";
  totalRecipients: number;
  sentCount: number;
  failedCount: number;
  skippedCount: number;
  createdAt: string;
};

/** Manager WhatsApp numbers desk — one row per unique mobile on leads. */
export type WhatsAppRecipient = {
  leadId: string;
  customerName: string;
  mobile: string;
  mobileDigits: string;
  consentGiven: boolean;
  eligible: boolean;
  ineligibleReason?: string | null;
  status: string;
  heat: string;
  source: string;
  destination?: string | null;
  ownerId?: string | null;
  createdAt?: string | null;
};

export type WhatsAppRecipientPage = {
  content: WhatsAppRecipient[];
  totalElements: number;
  totalPages: number;
  number: number;
  size: number;
};

export type WhatsAppRecipientSummary = {
  uniqueNumbers: number;
  consented: number;
  eligible: number;
  leadRowsScanned: number;
};

export type ZapierHookStatus = {
  id: string;
  label: string;
  configured: boolean;
  /** Hook URL/secret present and not paused by feature flag. */
  active?: boolean;
  env: string;
  zap: string;
  note?: string;
};

export type ZapierAutomationStatus = {
  hooks: ZapierHookStatus[];
  native?: {
    emailMode: string;
    whatsappMode: string;
    leadWebhookSecretConfigured: boolean;
    defaultCampaignDelivery: string;
    lifecycleAlerts: string;
    bookingWhatsApp: string;
    metaConfigured?: boolean;
    metaLeadgenIngestEnabled?: boolean;
    metaIntake?: string;
    migrateShadowEnabled?: boolean;
    automationDryRun?: boolean;
    legacyEffectsEnabled?: boolean;
    migrateShadow?: string;
    aiAgentEnabled?: boolean;
    aiAgentReady?: boolean;
    aiAgentProvider?: string;
    aiAgentStatus?: string;
    aiEmailWorkable?: boolean;
    aiWhatsappWorkable?: boolean;
  };
  zapier?: {
    eventsEnabled: boolean;
    eventsHookConfigured: boolean;
    eventsActive: boolean;
    eventStats?: Record<string, number>;
  };
  migrate?: {
    shadowEnabled: boolean;
    dryRun: boolean;
    legacyEffectsEnabled?: boolean;
    engineLive?: boolean;
    templates: { slug: string; name: string; active: boolean; version?: number | null }[];
  };
  docs: string[];
};

export type ApiErrorBody = {
  code?: string;
  message?: string;
  fieldErrors?: { field: string; message: string }[];
};

/** Prefer field-level Bean Validation messages over the generic "Check your input". */
export function formatApiError(err: unknown, fallback = "Request failed"): string {
  if (err instanceof ApiClientError) {
    // Prefer the human message (e.g. "Parameter 'ownerId' is not a valid UUID")
    // over raw fieldErrors like "expected a value of type UUID".
    if (err.body.message) return err.body.message;
    const fields = err.body.fieldErrors?.filter((f) => f.message).map((f) => f.message);
    if (fields && fields.length) return fields.join(" · ");
    return err.message || fallback;
  }
  if (err instanceof Error) return err.message;
  return fallback;
}

const LEGACY_TOKENS = ["st_access", "st_refresh"];

let accessToken: string | null = null;
let refreshInFlight: Promise<string | null> | null = null;

/** Access token lives in memory. The refresh token is an HttpOnly cookie. */
export const tokenStore = {
  getAccess: () => accessToken,
  setAccess: (token: string | null) => {
    accessToken = token;
  },
  forgetLegacy: () => {
    if (typeof window === "undefined") return;
    for (const key of LEGACY_TOKENS) localStorage.removeItem(key);
  },
  clear: () => {
    accessToken = null;
    if (typeof window === "undefined") return;
    for (const key of LEGACY_TOKENS) localStorage.removeItem(key);
  },
};

export function refreshAccess(): Promise<string | null> {
  if (typeof window === "undefined") return Promise.resolve(null);
  if (!refreshInFlight) {
    refreshInFlight = fetch("/api/auth/refresh", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    })
      .then(async (res) => {
        if (!res.ok) return null;
        const data = (await res.json()) as LoginResponse;
        if (!data.accessToken) return null;
        tokenStore.setAccess(data.accessToken);
        return data.accessToken;
      })
      .catch(() => null)
      .finally(() => {
        refreshInFlight = null;
      });
  }
  return refreshInFlight;
}

export class ApiClientError extends Error {
  status: number;
  body: ApiErrorBody;
  constructor(status: number, body: ApiErrorBody) {
    super(body.message || `Request failed (${status})`);
    this.name = "ApiClientError";
    this.status = status;
    this.body = body;
  }
}

async function request<T>(path: string, init?: RequestInit, retried = false): Promise<T> {
  const access = tokenStore.getAccess();
  const headers = new Headers(init?.headers);
  headers.set("Content-Type", "application/json");
  if (access) headers.set("Authorization", `Bearer ${access}`);
  const res = await fetch(path, { ...init, headers, credentials: "include" });

  if (res.status === 401 && !retried && !path.startsWith("/api/auth/")) {
    const renewed = await refreshAccess();
    if (renewed) return request(path, init, true);
    tokenStore.clear();
    if (typeof window !== "undefined" && !window.location.pathname.startsWith("/login")) {
      window.location.href = "/login";
    }
  }

  if (!res.ok) {
    let body: ApiErrorBody = {};
    try {
      body = await res.json();
    } catch {
      /* ignore */
    }
    throw new ApiClientError(res.status, body);
  }
  if (res.status === 204 || res.status === 205) return undefined as T;
  const text = await res.text();
  if (!text) return undefined as T;
  return JSON.parse(text) as T;
}

function qs(params: Record<string, string | number | boolean | undefined | null>): string {
  const parts = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== null && v !== "")
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
  return parts.length ? `?${parts.join("&")}` : "";
}

export const api = {
  login: (email: string, password: string) =>
    request<LoginResponse>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }),

  me: () => request<components["schemas"]["UserInfo"]>("/api/auth/me"),

  myPresence: () =>
    request<{
      id: string;
      fullName: string | null;
      loginAt: string;
      logoutAt: string | null;
      open: boolean;
      paused?: boolean;
      logoutReason?: string | null;
      elapsedSeconds: number;
    } | null>("/api/auth/presence"),

  getDayHours: (day?: string) =>
    request<{
      workDate: string;
      live: boolean;
      people: Array<{
        userId: string;
        fullName: string | null;
        email: string | null;
        seconds: number;
        open: boolean;
        paused?: boolean;
        sessions: number;
        firstSignIn?: string | null;
        lastSignOut?: string | null;
      }>;
    }>(`/api/auth/presence/hours${qs({ day })}`),

  getPersonDayHours: (userId: string, day?: string) =>
    request<{
      workDate: string;
      userId: string;
      fullName: string | null;
      email: string | null;
      seconds: number;
      open: boolean;
      paused?: boolean;
      sessions: number;
      firstSignIn?: string | null;
      lastSignOut?: string | null;
      segments: Array<{
        id: string;
        loginAt: string;
        logoutAt: string | null;
        open: boolean;
        paused: boolean;
        logoutReason: string | null;
        elapsedSeconds: number;
      }>;
    }>(`/api/auth/presence/hours/${encodeURIComponent(userId)}${qs({ day })}`),

  getPersonHoursLog: (userId: string, from?: string, to?: string) =>
    request<{
      userId: string;
      fullName: string | null;
      email: string | null;
      from: string;
      to: string;
      totalSeconds: number;
      totalSessions: number;
      days: Array<{
        workDate: string;
        seconds: number;
        open: boolean;
        paused?: boolean;
        sessions: number;
        firstSignIn?: string | null;
        lastSignOut?: string | null;
        segments: Array<{
          id: string;
          loginAt: string;
          logoutAt: string | null;
          open: boolean;
          paused: boolean;
          logoutReason: string | null;
          elapsedSeconds: number;
        }>;
      }>;
    }>(`/api/auth/presence/hours/${encodeURIComponent(userId)}/log${qs({ from, to })}`),

  listFaceRoster: () =>
    request<
      Array<{
        userId: string;
        fullName: string | null;
        email: string | null;
        role: string;
        enrolled: boolean;
        enrolledAt?: string | null;
        sampleCount: number;
      }>
    >("/api/face/roster"),

  enrollFace: (body: {
    userId: string;
    descriptors: number[][];
    snapshotJpegBase64?: string;
  }) =>
    request<{
      userId: string;
      fullName: string | null;
      email: string | null;
      role: string;
      enrolled: boolean;
      enrolledAt?: string | null;
      sampleCount: number;
    }>("/api/face/enroll", { method: "POST", body: JSON.stringify(body) }),

  clearFaceEnrollment: (userId: string) =>
    request<void>(`/api/face/enroll/${encodeURIComponent(userId)}`, { method: "DELETE" }),

  verifyFace: (body: {
    subjectUserId?: string;
    descriptor: number[];
    purpose: string;
    snapshotJpegBase64?: string;
    loginSessionId?: string;
    note?: string;
  }) =>
    request<{
      id: string;
      subjectUserId: string | null;
      matchedUserId: string | null;
      matchedFullName: string | null;
      matchedEmail: string | null;
      purpose: string;
      result: string;
      score: number | null;
      threshold: number;
      createdAt: string;
    }>("/api/face/verify", { method: "POST", body: JSON.stringify(body) }),

  listFaceVerificationLog: (day?: string) =>
    request<
      Array<{
        id: string;
        subjectUserId: string | null;
        subjectName: string | null;
        matchedUserId: string | null;
        matchedName: string | null;
        verifiedBy: string;
        verifiedByName: string | null;
        purpose: string;
        result: string;
        score: number | null;
        hasSnapshot: boolean;
        createdAt: string;
      }>
    >(`/api/face/log${qs({ day })}`),

  pauseDeskHours: () =>
    request<{
      id: string;
      open: boolean;
      paused: boolean;
      elapsedSeconds: number;
    }>("/api/auth/presence/pause", { method: "POST" }),

  resumeDeskHours: () =>
    request<{
      id: string;
      open: boolean;
      paused: boolean;
      elapsedSeconds: number;
    }>("/api/auth/presence/resume", { method: "POST" }),

  getPresenceBoard: () =>
    request<
      Array<{
        id: string;
        userId: string;
        fullName: string | null;
        email: string | null;
        role: string | null;
        loginAt: string;
        logoutAt: string | null;
        open: boolean;
        paused?: boolean;
        logoutReason?: string | null;
        elapsedSeconds: number;
      }>
    >("/api/auth/presence/team"),

  getLeads: (params: LeadListParams = {}) =>
    request<LeadPage>(`/api/leads${qs({ ...params, size: params.size ?? 20 })}`),

  getLeadSources: () =>
    request<{ source: string; total: number; open: number; quoted: number; booked: number; lost: number }[]>(
      "/api/leads/sources",
    ),

  getWebsiteAttempts: (params: { status?: string; source?: string; limit?: number } = {}) =>
    request<{ id: string; source?: string; status: string; errorMessage?: string | null; leadId?: string | null; createdAt: string }[]>(
      `/api/capture/website-attempts${qs(params)}`,
    ),

  validateCapturePayload: (payload: Record<string, unknown>) =>
    request<CaptureValidationResult>("/api/capture/validate", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  getLead: (id: string) => request<Lead>(`/api/leads/${id}`),

  getTodayFollowUps: (ownerId?: string) =>
    request<{
      overdueCount: number;
      dueTodayCount: number;
      upcomingCount: number;
      completedCount: number;
      overdue: Lead[];
      dueToday: Lead[];
      upcoming: Lead[];
      completed: Lead[];
    }>(`/api/leads/follow-ups/today${qs({ ownerId })}`),

  completeLeadFollowUp: (id: string, payload?: { notes?: string }) =>
    request<Lead>(`/api/leads/${id}/follow-ups/complete`, {
      method: "POST",
      body: JSON.stringify(payload ?? {}),
    }),

  rescheduleLeadFollowUp: (id: string, payload: { followUpAt: string; notes?: string }) =>
    request<Lead>(`/api/leads/${id}/follow-ups/reschedule`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  logLeadCall: (id: string, payload: { outcome: string; notes?: string }) =>
    request<{ id: string; outcome: string; notes?: string | null; actorName?: string | null; createdAt: string }>(
      `/api/leads/${id}/calls`,
      { method: "POST", body: JSON.stringify(payload) },
    ),

  listLeadCalls: (id: string) =>
    request<{ id: string; outcome: string; notes?: string | null; actorName?: string | null; createdAt: string }[]>(
      `/api/leads/${id}/calls`,
    ),

  createLead: (payload: LeadCreatePayload) =>
    request<Lead>("/api/leads", { method: "POST", body: JSON.stringify(payload) }),

  updateLead: (id: string, payload: LeadUpdatePayload) =>
    request<Lead>(`/api/leads/${id}`, { method: "PATCH", body: JSON.stringify(payload) }),

  updateLeadStatus: (id: string, payload: LeadStatusPayload) =>
    request<Lead>(`/api/leads/${id}/status`, { method: "PATCH", body: JSON.stringify(payload) }),

  deleteLead: (id: string, reason?: string) =>
    request<void>(`/api/leads/${id}`, {
      method: "DELETE",
      body: JSON.stringify(reason ? { reason } : {}),
    }),

  restoreLead: (id: string) =>
    request<Lead>(`/api/leads/${id}/restore`, { method: "POST", body: "{}" }),

  getLeadActivity: (id: string) => request<LeadActivity[]>(`/api/leads/${id}/activity`),

  getTrips: (active = true) => request<Trip[]>(`/api/trips${qs({ active })}`),

  getTrip: (id: string) => request<TripDetail>(`/api/trips/${id}`),

  createTrip: (payload: TripCreatePayload) =>
    request<TripDetail>("/api/trips", { method: "POST", body: JSON.stringify(payload) }),

  cloneTrip: (id: string, name?: string) =>
    request<{ trip: TripDetail; highlights: number; faqs: number; tags: number }>(`/api/trips/${id}/clone`, {
      method: "POST",
      body: JSON.stringify(name ? { name } : {}),
    }),

  setTripsActive: (ids: string[], active: boolean) =>
    request<{ updated: number; unchanged: number; missing: string[] }>("/api/trips/bulk-status", {
      method: "POST",
      body: JSON.stringify({ ids, active }),
    }),

  importTripDrafts: (trips: TripCreatePayload[]) =>
    request<{ created: number; names: string[] }>("/api/trips/import", {
      method: "POST",
      body: JSON.stringify({ trips }),
    }),

  updateTrip: (
    id: string,
    payload: TripUpdatePayload & {
      coverImageUrl?: string;
      metaTitle?: string;
      metaDescription?: string;
      contentBrief?: string;
    },
  ) => request<TripDetail>(`/api/trips/${id}`, { method: "PATCH", body: JSON.stringify(payload) }),

  getReviews: () => request<TrekReview[]>("/api/reviews"),

  createReview: (payload: { tripId: string; bookingId?: string; guestName: string; rating: number; body?: string }) =>
    request<TrekReview>("/api/reviews", { method: "POST", body: JSON.stringify(payload) }),

  updateReviewStatus: (id: string, status: "PENDING" | "PUBLISHED" | "HIDDEN") =>
    request<TrekReview>(`/api/reviews/${id}`, { method: "PATCH", body: JSON.stringify({ status }) }),

  getFaqs: () => request<TrekFaq[]>("/api/faqs"),

  createFaq: (payload: { tripId: string; question: string; answer: string; published?: boolean }) =>
    request<TrekFaq>("/api/faqs", { method: "POST", body: JSON.stringify(payload) }),

  updateFaq: (id: string, payload: { tripId: string; question: string; answer: string; published?: boolean }) =>
    request<TrekFaq>(`/api/faqs/${id}`, { method: "PATCH", body: JSON.stringify(payload) }),

  deleteFaq: (id: string) => request<void>(`/api/faqs/${id}`, { method: "DELETE" }),

  copyFaqs: (fromTripId: string, toTripId: string) =>
    request<{ copied: number; skipped: number }>("/api/faqs/copy", {
      method: "POST",
      body: JSON.stringify({ fromTripId, toTripId }),
    }),

  getHighlights: () => request<TrekHighlight[]>("/api/highlights"),

  createHighlight: (payload: {
    tripId: string;
    label: string;
    kind: "SUMMARY" | "CHIP";
    onCard?: boolean;
    published?: boolean;
    sortOrder?: number;
  }) => request<TrekHighlight>("/api/highlights", { method: "POST", body: JSON.stringify(payload) }),

  updateHighlight: (
    id: string,
    payload: {
      tripId: string;
      label: string;
      kind: "SUMMARY" | "CHIP";
      onCard?: boolean;
      published?: boolean;
      sortOrder?: number;
    },
  ) => request<TrekHighlight>(`/api/highlights/${id}`, { method: "PATCH", body: JSON.stringify(payload) }),

  deleteHighlight: (id: string) => request<void>(`/api/highlights/${id}`, { method: "DELETE" }),

  copyHighlights: (fromTripId: string, toTripId: string) =>
    request<{ copied: number; skipped: number }>("/api/highlights/copy", {
      method: "POST",
      body: JSON.stringify({ fromTripId, toTripId }),
    }),

  getTags: () => request<TrekTag[]>("/api/tags"),

  createTag: (payload: { tripId: string; label: string; kind: "TERRAIN" | "SEASON"; onCard?: boolean }) =>
    request<TrekTag>("/api/tags", { method: "POST", body: JSON.stringify(payload) }),

  updateTag: (id: string, payload: { tripId: string; label: string; kind: "TERRAIN" | "SEASON"; onCard?: boolean }) =>
    request<TrekTag>(`/api/tags/${id}`, { method: "PATCH", body: JSON.stringify(payload) }),

  deleteTag: (id: string) => request<void>(`/api/tags/${id}`, { method: "DELETE" }),

  copyTags: (fromTripId: string, toTripId: string) =>
    request<{ copied: number; skipped: number }>("/api/tags/copy", {
      method: "POST",
      body: JSON.stringify({ fromTripId, toTripId }),
    }),

  getWaypoints: () => request<TrekWaypoint[]>("/api/waypoints"),

  getBatchCompliance: (batchId: string) =>
    request<{
      batchId: string;
      tripName?: string;
      departureDate?: string;
      totalRequired: number;
      totalVerified: number;
      remainingItems: number;
      readyForDeparture: boolean;
      travellers: {
        travellerId: string;
        fullName?: string;
        age?: number | null;
        requiredCount: number;
        verifiedCount: number;
        items: {
          item: "ID_PROOF" | "MEDICAL_FITNESS" | "EMERGENCY_CONTACT" | "MINOR_CONSENT";
          required: boolean;
          status: "MISSING" | "IN_PROGRESS" | "VERIFIED";
          documentId?: string | null;
        }[];
      }[];
    }>(`/api/compliance/batches/${batchId}`),

  markTravellerChecklist: (
    travellerId: string,
    items: { item: "ID_PROOF" | "MEDICAL_FITNESS" | "EMERGENCY_CONTACT" | "MINOR_CONSENT"; status: "MISSING" | "IN_PROGRESS" | "VERIFIED" }[],
  ) =>
    request<unknown>(`/api/compliance/travellers/${travellerId}`, {
      method: "PUT",
      body: JSON.stringify({ items }),
    }),

  getTravellerCompliance: (travellerId: string) =>
    request<{
      travellerId: string;
      fullName?: string;
      requiredCount: number;
      verifiedCount: number;
      items: {
        item: "ID_PROOF" | "MEDICAL_FITNESS" | "EMERGENCY_CONTACT" | "MINOR_CONSENT";
        required: boolean;
        status: "MISSING" | "IN_PROGRESS" | "VERIFIED";
        documentId?: string | null;
      }[];
    }>(`/api/compliance/travellers/${travellerId}`),

  getTravellerDocuments: (travellerId: string) =>
    request<TravellerDocument[]>(`/api/documents${qs({ travellerId })}`),

  requestDocumentUpload: (payload: { travellerId: string; docType: TravellerDocument["docType"] }) =>
    request<{ uploadUrl: string; storageKey: string; expiresAt?: string }>("/api/documents/upload-url", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  confirmDocumentUpload: (payload: {
    storageKey: string;
    relatedType: "TRAVELLER";
    docType: TravellerDocument["docType"];
    travellerId: string;
    mimeType?: string;
    sizeBytes?: number;
  }) =>
    request<TravellerDocument>("/api/documents/confirm", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  createWaypoint: (payload: {
    tripId: string;
    name: string;
    kind: TrekWaypoint["kind"];
    latitude: number;
    longitude: number;
    altitudeM?: number | null;
    dayNumber?: number | null;
  }) => request<TrekWaypoint>("/api/waypoints", { method: "POST", body: JSON.stringify(payload) }),

  updateWaypoint: (
    id: string,
    payload: {
      tripId: string;
      name: string;
      kind: TrekWaypoint["kind"];
      latitude: number;
      longitude: number;
      altitudeM?: number | null;
      dayNumber?: number | null;
      sortOrder?: number;
    },
  ) => request<TrekWaypoint>(`/api/waypoints/${id}`, { method: "PATCH", body: JSON.stringify(payload) }),

  deleteWaypoint: (id: string) => request<void>(`/api/waypoints/${id}`, { method: "DELETE" }),

  listBatches: (tripId: string) => request<Batch[]>(`/api/trips/${tripId}/batches`),

  getUpcomingBatches: (params: { from?: string; to?: string; limit?: number; includeCancelled?: boolean } = {}) =>
    request<UpcomingBatch[]>(`/api/batches/upcoming${qs({ ...params })}`),

  generateBatches: (
    tripId: string,
    payload: {
      recurrence: {
        firstDeparture: string;
        lastDeparture: string;
        frequency: "DAILY" | "WEEKLY" | "MONTHLY";
        interval?: number;
      };
      maxCapacity: number;
      guideId?: string;
      transportPlan?: string;
    },
  ) =>
    request<{ created?: number; skipped?: number; requested?: number }>(
      `/api/trips/${tripId}/batches/generate`,
      { method: "POST", body: JSON.stringify(payload) },
    ),

  createBatch: (tripId: string, payload: BatchCreatePayload) =>
    request<Batch>(`/api/trips/${tripId}/batches`, { method: "POST", body: JSON.stringify(payload) }),

  updateBatch: (id: string, payload: BatchUpdatePayload) =>
    request<Batch>(`/api/batches/${id}`, { method: "PATCH", body: JSON.stringify(payload) }),

  getLeadMatchingBatches: (leadId: string) =>
    request<LeadBatchMatchResponse>(`/api/leads/${leadId}/matching-batches`),

  recommendBatches: (params: { tripId?: string; destination?: string; travelDate?: string; pax?: number } = {}) =>
    request<LeadBatchMatchResponse>(`/api/batches/recommend${qs({ ...params })}`),

  assignLeadBatch: (leadId: string, payload: AssignLeadBatchPayload) =>
    request<Lead>(`/api/leads/${leadId}/assign-batch`, { method: "POST", body: JSON.stringify(payload) }),

  convertLeadToBatch: (leadId: string, payload: ConvertLeadToBatchPayload) =>
    request<ConvertLeadToBatchResponse>(`/api/leads/${leadId}/convert-to-batch`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  transferBookingBatch: (bookingId: string, payload: BookingTransferBatchPayload) =>
    request<Booking>(`/api/bookings/${bookingId}/transfer-batch`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  getBatchCommandCenter: (batchId: string) =>
    request<BatchCommandCenter>(`/api/batches/${batchId}/command-center`),

  updateBatchOperations: (batchId: string, payload: BatchOperationsUpdatePayload) =>
    request<BatchCommandCenter>(`/api/batches/${batchId}/operations`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  dispatchBatch: (batchId: string, payload?: BatchLifecyclePayload) =>
    request<BatchCommandCenter>(`/api/batches/${batchId}/dispatch`, {
      method: "POST",
      body: JSON.stringify(payload ?? {}),
    }),

  completeBatch: (batchId: string, payload?: BatchLifecyclePayload) =>
    request<BatchCommandCenter>(`/api/batches/${batchId}/complete`, {
      method: "POST",
      body: JSON.stringify(payload ?? {}),
    }),

  getBatchWaitlist: (batchId: string) =>
    request<BatchWaitlistEntry[]>(`/api/batches/${batchId}/waitlist`),

  addBatchWaitlist: (batchId: string, payload: BatchWaitlistCreatePayload) =>
    request<BatchWaitlistEntry>(`/api/batches/${batchId}/waitlist`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  promoteBatchWaitlist: (batchId: string, entryId: string, payload?: ConvertLeadToBatchPayload) =>
    request<Booking>(`/api/batches/${batchId}/waitlist/${entryId}/promote`, {
      method: "POST",
      body: JSON.stringify(payload ?? {}),
    }),

  cancelBatchWaitlist: (batchId: string, entryId: string) =>
    request<void>(`/api/batches/${batchId}/waitlist/${entryId}`, { method: "DELETE" }),

  getBatchLeadDemand: (params: { from?: string; to?: string } = {}) =>
    request<BatchLeadDemandResponse>(`/api/batches/lead-demand${qs({ ...params })}`),

  broadcastBatch: (batchId: string, payload: BatchBroadcastPayload) =>
    request<BatchBroadcastResponse>(`/api/batches/${batchId}/broadcast`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  downloadBatchManifestCsv: async (batchId: string): Promise<string> => {
    const access = tokenStore.getAccess();
    const headers = new Headers();
    if (access) headers.set("Authorization", `Bearer ${access}`);
    const res = await fetch(`/api/batches/${batchId}/manifest.csv`, { headers, credentials: "include" });
    if (!res.ok) throw new Error(`Could not export manifest (${res.status})`);
    return res.text();
  },

  getGuides: (active = true) =>
    request<Guide[]>(`/api/vendors${qs({ category: "GUIDE", active })}`),

  createGuide: (payload: GuideCreatePayload) =>
    request<Guide>("/api/vendors", {
      method: "POST",
      body: JSON.stringify({ ...payload, category: "GUIDE" }),
    }),

  updateGuide: (id: string, payload: GuideUpdatePayload) =>
    request<Guide>(`/api/vendors/${id}`, { method: "PATCH", body: JSON.stringify(payload) }),

  getBookings: (params: { status?: string; tripId?: string; batchId?: string; customerId?: string } = {}) =>
    request<Booking[]>(`/api/bookings${qs({ ...params })}`),

  getBooking: (id: string) => request<Booking>(`/api/bookings/${id}`),

  createBooking: (payload: BookingCreatePayload) =>
    request<Booking>("/api/bookings", { method: "POST", body: JSON.stringify(payload) }),

  updateBookingStatus: (id: string, payload: BookingStatusPayload) =>
    request<Booking>(`/api/bookings/${id}/status`, { method: "PATCH", body: JSON.stringify(payload) }),

  getPayments: (params: { bookingId?: string; status?: string; amountType?: string } = {}) =>
    request<Payment[]>(`/api/payments${qs({ ...params })}`),

  getPaymentSummary: (bookingId: string) =>
    request<PaymentSummary>(`/api/payments/booking/${bookingId}/summary`),

  createPayment: (payload: PaymentCreatePayload) =>
    request<Payment>("/api/payments", { method: "POST", body: JSON.stringify(payload) }),

  updatePaymentStatus: (id: string, payload: PaymentStatusPayload) =>
    request<Payment>(`/api/payments/${id}/status`, { method: "PATCH", body: JSON.stringify(payload) }),

  getTasks: (params: TaskListParams = {}) =>
    request<Task[]>(`/api/tasks${qs({ ...params })}`),

  completeTask: (id: string, notes?: string) =>
    request<Task>(`/api/tasks/${id}/complete`, {
      method: "PATCH",
      ...(notes?.trim() ? { body: JSON.stringify({ notes: notes.trim() }) } : {}),
    }),

  getTaskDesk: (params: TaskDeskParams = {}) =>
    request<TeamTask[]>(`/api/tasks/desk${qs({ ...params })}`),

  createTasks: (payload: TaskCreatePayload) =>
    request<TeamTask[]>("/api/tasks", { method: "POST", body: JSON.stringify(payload) }),

  cancelTask: (id: string) => request<TeamTask>(`/api/tasks/${id}/cancel`, { method: "PATCH" }),

  getTeamBoard: (day?: string) => request<TeamBoard>(`/api/work/board${qs({ day })}`),

  getWorkLedger: (params: { day?: string; days?: number; userId?: string; limit?: number } = {}) =>
    request<WorkLedgerEntry[]>(`/api/work/ledger${qs({ ...params })}`),

  getIncidents: (status?: "OPEN" | "RESOLVED") =>
    request<FieldIncident[]>(`/api/incidents${qs({ status })}`),

  createIncident: (payload: { bookingId: string; kind: FieldIncident["kind"]; summary: string; occurredOn?: string }) =>
    request<FieldIncident>("/api/incidents", { method: "POST", body: JSON.stringify(payload) }),

  resolveIncident: (id: string, resolution: string) =>
    request<FieldIncident>(`/api/incidents/${id}/resolve`, {
      method: "POST",
      body: JSON.stringify({ resolution }),
    }),

  getOperations: (params: {
    travelDateFrom?: string;
    travelDateTo?: string;
    hotelStatus?: string;
    transportStatus?: string;
    paymentStatus?: string;
  } = {}) => request<OpsHandoff[]>(`/api/operations${qs({ ...params })}`),

  getOperation: (id: string) => request<OpsHandoff>(`/api/operations/${id}`),

  updateOperationArrangements: (id: string, payload: OpsArrangementsPayload) =>
    request<OpsHandoff>(`/api/operations/${id}/arrangements`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  addOperationNote: (id: string, payload: OpsNotePayload) =>
    request<OpsHandoff>(`/api/operations/${id}/notes`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  generateTripSheet: (id: string) =>
    request<OpsHandoff>(`/api/operations/${id}/trip-sheet`, { method: "POST" }),

  getNotifications: (unreadOnly = false) =>
    request<NotificationFeed>(`/api/notifications${qs({ unreadOnly })}`),

  markNotificationRead: (id: string) =>
    request<NotificationItem>(`/api/notifications/${id}/read`, { method: "PATCH" }),

  markAllNotificationsRead: () =>
    request<{ updated: number }>("/api/notifications/read-all", { method: "POST" }),

  getCustomers: (search?: string) =>
    request<CustomerListItem[]>(`/api/customers${qs({ search })}`),

  getCustomer: (id: string) => request<CustomerDetail>(`/api/customers/${id}`),

  updateCustomer: (id: string, payload: CustomerUpdatePayload) =>
    request<CustomerDetail>(`/api/customers/${id}`, { method: "PATCH", body: JSON.stringify(payload) }),

  getDashboardSummary: (period?: "today" | "month") =>
    request<DashboardSummary>(`/api/dashboard/summary${qs({ period })}`),

  getDashboardPerformance: (monthOrParams?: string | { month?: string; day?: string }) => {
    const params =
      typeof monthOrParams === "string" || monthOrParams == null
        ? { month: monthOrParams }
        : monthOrParams;
    return request<DashboardPerformance>(`/api/dashboard/performance${qs(params)}`);
  },

  getLeadHygiene: (ownerId?: string) =>
    request<LeadHygiene>(`/api/dashboard/lead-hygiene${qs({ ownerId })}`),

  getLeadJourney: (params: { from?: string; to?: string; ownerId?: string } = {}) =>
    request<LeadJourney>(`/api/dashboard/lead-journey${qs({ ...params })}`),

  /**
   * Call queue lives under `/api/work/call-queue` (not `/api/leads/...`) so a
   * missing/old backend can never bind the path as `GET /api/leads/{id}` and
   * return `Parameter 'id' is not a valid UUID`. Legacy alias kept as fallback.
   */
  getWorkQueue: async (params: { ownerId?: string; bucket?: WorkQueueBucket; limit?: number } = {}) => {
    try {
      return await request<WorkQueue>(`/api/work/call-queue${qs({ ...params })}`);
    } catch (err) {
      if (err instanceof ApiClientError && (err.status === 404 || err.status === 405)) {
        return request<WorkQueue>(`/api/leads/work-queue${qs({ ...params })}`);
      }
      throw err;
    }
  },

  getTargets: (month?: string) => request<TargetsList>(`/api/targets${qs({ month })}`),

  getTargetProgress: (month?: string) =>
    request<TargetsProgress>(`/api/targets/progress${qs({ month })}`),

  upsertTarget: (payload: TargetUpsertPayload) =>
    request<TargetRow>("/api/targets", { method: "PUT", body: JSON.stringify(payload) }),

  deleteTarget: (id: string) => request<void>(`/api/targets/${id}`, { method: "DELETE" }),

  getSalesUsers: () => request<SalesUser[]>("/api/users/sales"),

  getTeamUsers: (params: { role?: string; active?: boolean } = {}) =>
    request<TeamUser[]>(`/api/users${qs({ ...params })}`),

  createTeamUser: (payload: TeamUserCreatePayload) =>
    request<TeamUser>("/api/users", { method: "POST", body: JSON.stringify(payload) }),

  updateTeamUser: (id: string, payload: TeamUserUpdatePayload) =>
    request<TeamUser>(`/api/users/${id}`, { method: "PATCH", body: JSON.stringify(payload) }),

  /** Soft-remove: deactivates login. ADMIN/CEO only. */
  deleteTeamUser: (id: string) =>
    request<void>(`/api/users/${id}`, { method: "DELETE" }),

  getSalesFunnel: (params: ReportFilterParams = {}) =>
    request<SalesFunnelData>(`/api/analytics/funnel${qs(params)}`),

  getTripPerformance: (params: ReportFilterParams = {}) =>
    request<TripPerformanceData>(`/api/analytics/trips${qs(params)}`),

  getTeamPerformance: (params: ReportFilterParams = {}) =>
    request<TeamPerformanceData>(`/api/analytics/team${qs(params)}`),

  getOperationsReadiness: (params: ReportFilterParams = {}) =>
    request<OperationsReadinessData>(`/api/analytics/operations${qs(params)}`),

  getCustomerInsights: (params: ReportFilterParams = {}) =>
    request<CustomerInsightsData>(`/api/analytics/customers${qs(params)}`),

  getAuditLog: (params: AuditSearchParams = {}) =>
    request<AuditSearchData>(`/api/analytics/audit${qs(params)}`),

  getInboxThreads: (params: InboxListParams = {}) =>
    request<InboxPage>(`/api/v1/threads${qs({ ...params })}`),

  getInboxThread: (id: string) => request<InboxThread>(`/api/v1/threads/${id}`),

  markInboxThreadRead: (id: string) =>
    request<InboxThread>(`/api/v1/threads/${id}/read`, { method: "POST" }),

  updateInboxThread: (id: string, payload: { assignedTo?: string | null; status?: string }) =>
    request<InboxThread>(`/api/v1/threads/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  getTimeline: (subjectType: string, subjectId: string) =>
    request<TimelineEntry[]>(`/api/timeline/${subjectType}/${subjectId}`),

  getWhatsAppTemplates: () =>
    request<
      {
        code: string;
        interaktName?: string;
        label: string;
        languageCode?: string;
        expectedParams: number;
        enabled: boolean;
        category?: string;
        approvalStatus?: string;
      }[]
    >("/api/whatsapp/templates"),

  sendWhatsApp: (payload: {
    subjectType: "LEAD" | "CUSTOMER" | "BOOKING";
    subjectId: string;
    templateCode: string;
    mobile: string;
    bodyValues?: string[];
  }) =>
    request<{ id: string; status: string }>("/api/whatsapp/send", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  getEmailTemplates: () =>
    request<
      {
        code: string;
        label: string;
        subjectLine: string;
        body?: string;
        expectedParams: number;
        category?: string;
        approvalStatus?: string;
      }[]
    >("/api/v1/email/templates"),

  sendEmail: (payload: {
    subjectType: "LEAD" | "CUSTOMER" | "BOOKING";
    subjectId: string;
    templateCode?: string;
    email: string;
    subject?: string;
    bodyValues?: string[];
  }) =>
    request<{ id: string; status: string }>("/api/v1/email/send", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  createEmailCampaign: (payload: {
    name: string;
    leadIds: string[];
    templateCode?: string;
    subject?: string;
    body?: string;
    deliveryMode?: "ZAPIER" | "INLINE";
  }) =>
    request<EmailCampaignSummary>("/api/v1/email/campaigns", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  listEmailCampaigns: () => request<EmailCampaignSummary[]>("/api/v1/email/campaigns"),

  getEmailCampaign: (id: string) => request<EmailCampaignSummary>(`/api/v1/email/campaigns/${id}`),

  getEmailCampaignRecipients: (id: string) =>
    request<CampaignRecipientRow[]>(`/api/v1/email/campaigns/${id}/recipients`),

  cancelEmailCampaign: (id: string) =>
    request<EmailCampaignSummary>(`/api/v1/email/campaigns/${id}/cancel`, { method: "POST" }),

  createWhatsAppCampaign: (payload: {
    name: string;
    leadIds: string[];
    templateCode?: string;
    body?: string;
    deliveryMode?: "ZAPIER" | "INLINE";
  }) =>
    request<WhatsAppCampaignSummary>("/api/whatsapp/campaigns", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  listWhatsAppCampaigns: () => request<WhatsAppCampaignSummary[]>("/api/whatsapp/campaigns"),

  getWhatsAppCampaign: (id: string) =>
    request<WhatsAppCampaignSummary>(`/api/whatsapp/campaigns/${id}`),

  getWhatsAppCampaignRecipients: (id: string) =>
    request<CampaignRecipientRow[]>(`/api/whatsapp/campaigns/${id}/recipients`),

  cancelWhatsAppCampaign: (id: string) =>
    request<WhatsAppCampaignSummary>(`/api/whatsapp/campaigns/${id}/cancel`, { method: "POST" }),

  getWhatsAppRecipients: (params: {
    search?: string;
    status?: string;
    heat?: string;
    source?: string;
    quietDays?: number;
    eligibleOnly?: boolean;
    page?: number;
    size?: number;
  } = {}) =>
    request<WhatsAppRecipientPage>(`/api/whatsapp/recipients${qs(params)}`),

  getWhatsAppRecipientSummary: () =>
    request<WhatsAppRecipientSummary>("/api/whatsapp/recipients/summary"),

  getZapierAutomationStatus: () =>
    request<ZapierAutomationStatus>("/api/v1/automation/zapier/status"),

  getAutomationWorkflows: () =>
    request<AutomationWorkflowsOverview>("/api/v1/automation/workflows"),

  getAutomationWorkflowRuns: (id: string, params: { status?: string; limit?: number } = {}) =>
    request<AutomationWorkflowRun[]>(`/api/v1/automation/workflows/${id}/runs${qs(params)}`),

  pauseAutomationWorkflow: (id: string) =>
    request<{ workflowId: string; versionNumber: number; status: string }>(
      `/api/v1/automation/workflows/${id}/pause`,
      { method: "POST" },
    ),

  resumeAutomationWorkflow: (id: string) =>
    request<{ workflowId: string; versionNumber: number; status: string }>(
      `/api/v1/automation/workflows/${id}/resume`,
      { method: "POST" },
    ),

  getAutomationFailures: (params: { status?: string; limit?: number } = {}) =>
    request<AutomationWorkflowFailure[]>(`/api/v1/automation/workflows/failures${qs(params)}`),

  resolveAutomationFailure: (id: string) =>
    request<AutomationWorkflowFailure>(`/api/v1/automation/workflows/failures/${id}/resolve`, {
      method: "POST",
    }),

  getFinanceOverview: (params: { from?: string; to?: string } = {}) =>
    request<FinanceOverview>(`/api/finance/overview${qs(params)}`),

  getFinancePnL: (params: { from?: string; to?: string } = {}) =>
    request<FinancePnL>(`/api/finance/pnl${qs(params)}`),

  getFinanceExpenses: (params: { from?: string; to?: string } = {}) =>
    request<FinanceExpense[]>(`/api/finance/expenses${qs(params)}`),

  createFinanceExpense: (payload: FinanceExpenseCreatePayload) =>
    request<FinanceExpense>("/api/finance/expenses", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  voidFinanceExpense: (id: string) =>
    request<FinanceExpense>(`/api/finance/expenses/${id}/void`, { method: "POST" }),

  getFinanceAging: () => request<FinanceAging>("/api/finance/aging"),

  getFinanceCashflow: (params: { from?: string; to?: string } = {}) =>
    request<FinanceCashflow>(`/api/finance/cashflow${qs(params)}`),

  getFinanceTax: (params: { from?: string; to?: string } = {}) =>
    request<FinanceTax>(`/api/finance/tax${qs(params)}`),

  getFinanceTripPnL: () => request<FinanceTripPnL>("/api/finance/trip-pnl"),

  getFinanceInvoices: () => request<FinanceInvoice[]>("/api/finance/invoices"),

  getFinanceInvoice: (id: string) => request<FinanceInvoice>(`/api/finance/invoices/${id}`),

  createFinanceInvoice: (payload: FinanceInvoiceCreatePayload) =>
    request<FinanceInvoice>("/api/finance/invoices", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  updateFinanceInvoiceStatus: (id: string, status: string) =>
    request<FinanceInvoice>(`/api/finance/invoices/${id}/status`, {
      method: "POST",
      body: JSON.stringify({ status }),
    }),

  queueFinanceInvoiceWhatsapp: (id: string) =>
    request<FinanceInvoice>(`/api/finance/invoices/${id}/queue-whatsapp`, { method: "POST" }),

  getFinancePayouts: () => request<FinancePayout[]>("/api/finance/payouts"),

  createFinancePayout: (payload: FinancePayoutCreatePayload) =>
    request<FinancePayout>("/api/finance/payouts", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  updateFinancePayoutStatus: (id: string, status: string) =>
    request<FinancePayout>(`/api/finance/payouts/${id}/status`, {
      method: "POST",
      body: JSON.stringify({ status }),
    }),

  getFinanceBudgets: (month?: string) =>
    request<FinanceBudget>(`/api/finance/budgets${qs({ month })}`),

  upsertFinanceBudget: (payload: {
    periodMonth: string;
    category: string;
    budgetAmount: number;
    notes?: string;
  }) =>
    request<FinanceBudget>("/api/finance/budgets", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  getVendors: (params: { category?: string; active?: boolean } = {}) =>
    request<Guide[]>(`/api/vendors${qs({ ...params, active: params.active ?? true })}`),

  createVendor: (payload: Record<string, unknown>) =>
    request<Guide>("/api/vendors", { method: "POST", body: JSON.stringify(payload) }),

  getAttendanceDays: () =>
    request<
      Array<{
        id: string;
        userId: string;
        userName: string | null;
        workDate: string;
        checkInAt: string | null;
        checkOutAt: string | null;
        status: string;
        clockSkewFlagged: boolean;
        lateFlagged: boolean;
        workedMinutes: number | null;
        overtimeMinutes: number | null;
        compOffMinutes: number | null;
        ruleVersion: number | null;
        notes: string | null;
      }>
    >("/api/attendance/days"),

  getAttendanceSettings: () =>
    request<{
      rule: {
        version: number;
        effectiveFrom: string;
        graceMinutes: number;
        halfDayMinutes: number;
        fullDayMinutes: number;
        lateMarksToHalfDay: number;
        overtimeAfterMinutes: number;
      } | null;
      shifts: Array<{ id: string; name: string; start: string; end: string }>;
      weeklyOff: number[];
      holidays: Array<{ id: string; date: string; name: string }>;
      assignments: Array<{ id: string; userId: string; shiftId: string; effectiveFrom: string; effectiveTo: string | null }>;
    }>("/api/attendance/settings"),

  saveAttendanceRule: (payload: {
    effectiveFrom: string;
    graceMinutes: number;
    halfDayMinutes: number;
    fullDayMinutes: number;
    lateMarksToHalfDay: number;
    overtimeAfterMinutes: number;
  }) =>
    request<unknown>("/api/attendance/rules", { method: "POST", body: JSON.stringify(payload) }),

  saveAttendanceShift: (payload: { name: string; start: string; end: string }) =>
    request<unknown>("/api/attendance/shifts", { method: "POST", body: JSON.stringify(payload) }),

  assignAttendanceShift: (payload: { userId: string; shiftId: string; effectiveFrom: string }) =>
    request<unknown>("/api/attendance/shift-assignments", { method: "POST", body: JSON.stringify(payload) }),

  saveHoliday: (payload: { date: string; name: string }) =>
    request<unknown>("/api/attendance/holidays", { method: "POST", body: JSON.stringify(payload) }),

  deleteHoliday: (id: string) => request<unknown>(`/api/attendance/holidays/${id}`, { method: "DELETE" }),

  saveWeeklyOff: (days: number[]) =>
    request<unknown>("/api/attendance/weekly-off", { method: "PUT", body: JSON.stringify({ days }) }),

  assignReportsToBulk: (assignments: Array<{ userId: string; reportsTo: string | null }>) =>
    request<void>("/api/attendance/team/reports-to", {
      method: "PUT",
      body: JSON.stringify({ assignments }),
    }),

  cancelBasecampLeave: (id: string) =>
    request<Record<string, unknown>>(`/api/basecamp/leave/${id}/cancel`, { method: "POST" }),

  punchAttendance: (payload: { type: "CHECK_IN" | "CHECK_OUT"; deviceTime: string }) =>
    request<{
      id: string;
      workDate: string;
      checkInAt: string | null;
      checkOutAt: string | null;
      clockSkewFlagged: boolean;
    }>("/api/attendance/punches", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  getBasecampAttendance: (params: { from?: string; to?: string } = {}) =>
    request<Record<string, unknown>[]>(`/api/basecamp/attendance${qs(params)}`),

  upsertBasecampAttendance: (payload: Record<string, unknown>) =>
    request<Record<string, unknown>>("/api/basecamp/attendance", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  getBasecampLeave: () => request<Record<string, unknown>[]>("/api/basecamp/leave"),

  createBasecampLeave: (payload: Record<string, unknown>) =>
    request<Record<string, unknown>>("/api/basecamp/leave", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  reviewBasecampLeave: (id: string, status: string, note?: string) =>
    request<Record<string, unknown>>(`/api/basecamp/leave/${id}/review`, {
      method: "POST",
      body: JSON.stringify({ status, note }),
    }),

  getBasecampPayroll: (month?: string) =>
    request<Record<string, unknown>[]>(`/api/basecamp/payroll${qs({ month })}`),

  upsertBasecampPayroll: (payload: Record<string, unknown>) =>
    request<Record<string, unknown>>("/api/basecamp/payroll", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  getTeamsSalary: (params: { month?: string; role?: string } = {}) =>
    request<TeamsSalaryMonth>(`/api/finance/teams-salary${qs(params)}`),

  generateTeamsSalary: (month?: string) =>
    request<TeamsSalaryMonth>(`/api/finance/teams-salary/generate${qs({ month })}`, { method: "POST" }),

  upsertTeamsSalaryLine: (payload: {
    userId: string;
    periodMonth: string;
    basicPay?: number;
    allowances?: number;
    deductions?: number;
    status?: string;
    notes?: string;
    monthlySalaryDefault?: number;
  }) =>
    request<TeamsSalaryLine>("/api/finance/teams-salary/lines", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  payTeamsSalaryLine: (userId: string, month?: string, paymentRef?: string) =>
    request<TeamsSalaryLine>(`/api/finance/teams-salary/lines/${userId}/pay${qs({ month })}`, {
      method: "POST",
      body: JSON.stringify({ paymentRef }),
    }),

  payApprovedTeamsSalary: (month?: string, paymentRef?: string) =>
    request<TeamsSalaryMonth>(`/api/finance/teams-salary/pay-approved${qs({ month })}`, {
      method: "POST",
      body: JSON.stringify({ paymentRef }),
    }),

  getMyTeamsSalary: (month?: string) =>
    request<TeamsSalaryLine>(`/api/finance/teams-salary/me${qs({ month })}`),

  getTeamsSalaryDays: (params: { month?: string; userId?: string } = {}) =>
    request<TeamsSalaryDay[]>(`/api/finance/teams-salary/days${qs(params)}`),

  getBasecampInventory: () => request<Record<string, unknown>[]>("/api/basecamp/inventory"),

  createBasecampInventory: (payload: Record<string, unknown>) =>
    request<Record<string, unknown>>("/api/basecamp/inventory", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  adjustBasecampInventory: (id: string, quantity: number) =>
    request<Record<string, unknown>>(`/api/basecamp/inventory/${id}/quantity`, {
      method: "POST",
      body: JSON.stringify({ quantity }),
    }),

  getBasecampVisitors: () => request<Record<string, unknown>[]>("/api/basecamp/visitors"),

  checkInBasecampVisitor: (payload: Record<string, unknown>) =>
    request<Record<string, unknown>>("/api/basecamp/visitors", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  checkOutBasecampVisitor: (id: string) =>
    request<Record<string, unknown>>(`/api/basecamp/visitors/${id}/checkout`, { method: "POST" }),

  getBasecampSettings: () => request<Record<string, string>>("/api/basecamp/settings"),

  updateBasecampSetting: (key: string, value: string) =>
    request<Record<string, string>>("/api/basecamp/settings", {
      method: "POST",
      body: JSON.stringify({ key, value }),
    }),

  /** ADR 0008 — Meta Marketing (server-side Graph proxy). */
  listMetaAdAccounts: () => request<MetaAdAccount[]>("/api/marketing/meta/ad-accounts"),

  listMetaCampaigns: (accountId: string, params?: { after?: string; limit?: number }) =>
    request<MetaPage<MetaCampaign>>(
      `/api/marketing/meta/ad-accounts/${encodeURIComponent(accountId)}/campaigns${qs({
        after: params?.after,
        limit: params?.limit ?? 25,
      })}`,
    ),

  getMetaInsights: (
    accountId: string,
    params?: { datePreset?: string; since?: string; until?: string; level?: string },
  ) =>
    request<MetaInsights>(
      `/api/marketing/meta/ad-accounts/${encodeURIComponent(accountId)}/insights${qs({
        datePreset: params?.datePreset,
        since: params?.since,
        until: params?.until,
        level: params?.level ?? "campaign",
      })}`,
    ),

  getMetaUsage: (days = 15, limit = 50) =>
    request<MetaUsageSummary>(`/api/marketing/meta/usage${qs({ days, limit })}`),

  getMetaDiagnostics: () => request<MetaDiagnostics>("/api/marketing/meta/diagnostics"),

  getMetaLeadgenEvents: (params: { status?: string; days?: number; limit?: number } = {}) =>
    request<MetaLeadgenReport>(`/api/marketing/meta/leadgen-events${qs(params)}`),

  retryMetaLeadgenEvent: (id: string) =>
    request<{ id: string; metaLeadId: string; status: string; leadId: string; errorMessage: string }>(
      `/api/marketing/meta/leadgen-events/${encodeURIComponent(id)}/retry`,
      { method: "POST" },
    ),

  backfillMetaLeadgen: (params: { formId: string; pageId?: string; limit?: number }) =>
    request<{
      formId: string;
      scanned: number;
      queuedOrRetried: number;
      skippedAlreadyHandled: number;
      graphRows: number;
    }>(`/api/marketing/meta/leadgen/backfill${qs(params)}`, { method: "POST" }),

  getMarketingOverview: (params: { range?: string; from?: string; to?: string } = {}) =>
    request<MarketingOverview>(`/api/marketing/overview${qs(params)}`),

  getCampaignLeads: (params: {
    source?: string;
    campaignKey?: string;
    status?: string;
    heat?: string;
    search?: string;
    range?: string;
    from?: string;
    to?: string;
    page?: number;
    size?: number;
  } = {}) =>
    request<CampaignLeadsPage>(`/api/marketing/campaigns/leads${qs(params)}`),

  getLandingPagesReport: (params: { range?: string; from?: string; to?: string } = {}) =>
    request<LandingPagesReport>(`/api/marketing/landing-pages${qs(params)}`),

  getLandingPageLeads: (
    tripId: string,
    params: { range?: string; from?: string; to?: string; limit?: number } = {},
  ) =>
    request<CampaignLeadRow[]>(
      `/api/marketing/landing-pages/${encodeURIComponent(tripId)}/leads${qs(params)}`,
    ),

  getCaptureSummary: (days = 30) =>
    request<CaptureSummary>(`/api/marketing/capture/summary${qs({ days })}`),

  validateCapture: (payload: Record<string, unknown>) =>
    request<CaptureValidationResult>("/api/capture/validate", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  getPipelineStages: () => request<PipelineStage[]>("/api/pipeline-stages"),

  getOpportunities: (params: OpportunityListParams = {}) =>
    request<Opportunity[]>(`/api/opportunities${qs({ ...params })}`),

  createOpportunity: (payload: OpportunityCreatePayload) =>
    request<Opportunity>("/api/opportunities", { method: "POST", body: JSON.stringify(payload) }),

  moveOpportunityStage: (id: string, stageKey: string) =>
    request<Opportunity>(`/api/opportunities/${id}/stage`, {
      method: "PATCH",
      body: JSON.stringify({ stageKey }),
    }),

  closeOpportunity: (id: string, payload: { outcome: "WON" | "LOST"; note?: string }) =>
    request<Opportunity>(`/api/opportunities/${id}/close`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  getForecast: (from: string, to: string) =>
    request<RevenueForecast>(`/api/forecast${qs({ from, to })}`),

  getForecastReport: (params: { from: string; to: string; ownerId?: string }) =>
    request<ForecastReport>(`/api/analytics/forecast${qs(params)}`),

  getPipelineReport: (params: { from?: string; to?: string; ownerId?: string; staleAfterDays?: number } = {}) =>
    request<PipelineReport>(`/api/analytics/pipeline${qs(params)}`),
};

export type MetaAdAccount = {
  id: string;
  name: string;
  currency?: string | null;
  accountStatus?: number | null;
};

export type MetaCampaign = {
  id: string;
  name: string;
  status?: string | null;
  effectiveStatus?: string | null;
  objective?: string | null;
  updatedTime?: string | null;
};

export type MetaPage<T> = {
  data: T[];
  nextCursor?: string | null;
  hasMore: boolean;
};

export type MetaInsightRow = {
  campaignId?: string | null;
  campaignName?: string | null;
  adsetId?: string | null;
  adsetName?: string | null;
  adId?: string | null;
  adName?: string | null;
  impressions?: string | null;
  clicks?: string | null;
  spend?: string | null;
  cpc?: string | null;
  cpm?: string | null;
  ctr?: string | null;
  dateStart?: string | null;
  dateStop?: string | null;
};

export type MetaInsights = {
  accountId: string;
  datePreset?: string | null;
  since?: string | null;
  until?: string | null;
  rows: MetaInsightRow[];
};

export type MetaApiCallLogRow = {
  id: string;
  correlationId: string;
  operation: string;
  accountId?: string | null;
  graphVersion: string;
  httpStatus?: number | null;
  success: boolean;
  errorCode?: string | null;
  createdAt: string;
};

export type MetaUsageSummary = {
  successCount: number;
  failureCount: number;
  window: { from: string; to: string };
  recent: MetaApiCallLogRow[];
};

export type MetaDiagnostics = {
  config: {
    accessTokenSet: boolean;
    appSecretSet: boolean;
    webhookVerifyTokenSet: boolean;
    appIdSet: boolean;
    adAccountAllowlistSet: boolean;
  };
  status:
    | "CONFIG_MISSING"
    | "AUTH_FAILURE"
    | "PERMISSION_FAILURE"
    | "ACCOUNT_INACCESSIBLE"
    | "RATE_LIMITED"
    | "UNAVAILABLE"
    | "OK";
  message: string;
  graphVersion: string;
  graphUserId?: string | null;
  visibleAdAccountCount?: number | null;
  webhookConfigReady: boolean;
  capabilities?: {
    adsEnabled: boolean;
    leadsEnabled: boolean;
    granted: string[];
    missingForAds: string[];
    missingForLeads: string[];
    missingPageAccess: string[];
  };
};

export type MarketingTopline = {
  leads: number;
  open: number;
  contacted: number;
  quoted: number;
  booked: number;
  lost: number;
  conversionRate: number;
  contactedRate: number;
  pipelineValue: number;
  bookedRevenue: number;
  collectedRevenue: number;
  avgResponseMinutes?: number | null;
};

export type MarketingChannelRow = {
  source: string;
  leads: number;
  open: number;
  contacted: number;
  interested: number;
  quoted: number;
  booked: number;
  lost: number;
  conversionRate: number;
  contactedRate: number;
  pipelineValue: number;
  bookedRevenue: number;
  collectedRevenue: number;
  avgResponseMinutes?: number | null;
};

export type CampaignAttributionRow = {
  campaignKey: string;
  source: string;
  utmSource?: string | null;
  utmMedium?: string | null;
  metaCampaignId?: string | null;
  metaFormId?: string | null;
  leads: number;
  open: number;
  quoted: number;
  booked: number;
  lost: number;
  conversionRate: number;
  pipelineValue: number;
  bookedRevenue: number;
  lastLeadAt?: string | null;
};

export type MarketingOverview = {
  range: string;
  from?: string | null;
  to?: string | null;
  topline: MarketingTopline;
  channels: MarketingChannelRow[];
  campaigns: CampaignAttributionRow[];
  daily: { day: string; leads: number; booked: number }[];
};

export type CampaignLeadRow = {
  id: string;
  customerName: string;
  mobileNumber: string;
  whatsappNumber?: string | null;
  email?: string | null;
  source: string;
  status: string;
  heat: string;
  destination?: string | null;
  tripId?: string | null;
  budget?: number | null;
  ownerId?: string | null;
  ownerName?: string | null;
  consentGiven: boolean;
  callCount: number;
  lastContactedAt?: string | null;
  followUpDate?: string | null;
  followUpAt?: string | null;
  utmSource?: string | null;
  utmMedium?: string | null;
  utmCampaign?: string | null;
  utmContent?: string | null;
  landingPage?: string | null;
  metaCampaignId?: string | null;
  metaAdId?: string | null;
  metaFormId?: string | null;
  bookingRef?: string | null;
  bookedRevenue?: number | null;
  createdAt: string;
};

export type CampaignLeadsPage = {
  content: CampaignLeadRow[];
  totalElements: number;
  totalPages: number;
  page: number;
  size: number;
};

export type LandingPageRow = {
  tripId: string;
  name: string;
  slug: string;
  category: string;
  active: boolean;
  baseCost?: number | null;
  durationDays: number;
  hasCoverImage: boolean;
  hasMetaTitle: boolean;
  hasMetaDescription: boolean;
  hasContentBrief: boolean;
  upcomingBatches: number;
  reviewCount: number;
  faqCount: number;
  readinessScore: number;
  enquiries: number;
  open: number;
  contacted: number;
  quoted: number;
  booked: number;
  lost: number;
  conversionRate: number;
  pipelineValue: number;
  bookedRevenue: number;
  lastEnquiryAt?: string | null;
};

export type LandingPagesReport = {
  range: string;
  summary: {
    totalPages: number;
    livePages: number;
    seoReadyPages: number;
    highReadinessPages: number;
    totalEnquiries: number;
    openEnquiries: number;
    quotedEnquiries: number;
    bookedEnquiries: number;
    conversionRate: number;
    bookedRevenue: number;
    unmatchedEnquiries: number;
  };
  pages: LandingPageRow[];
};

export type CaptureSummary = {
  days: number;
  webhookSources: {
    source: string;
    total: number;
    success: number;
    duplicate: number;
    failed: number;
    lastAttemptAt?: string | null;
  }[];
  topRejections: { reason: string; count: number }[];
  metaLeadgen: {
    total: number;
    processed: number;
    duplicate: number;
    failed: number;
    lastEventAt?: string | null;
  };
  leadsBySource: Record<string, number>;
};

export type CaptureValidationResult = {
  valid: boolean;
  duplicate: boolean;
  duplicateLeadId?: string | null;
  matchedTripId?: string | null;
  resolvedDestination?: string | null;
  normalizedMobile?: string | null;
  channel?: string | null;
  errors: string[];
  warnings: string[];
};

export type MetaLeadgenReport = {
  days: number;
  stats: {
    total: number;
    processed: number;
    duplicate: number;
    failed: number;
    lastEventAt?: string | null;
  };
  forms: {
    formId: string;
    pageId?: string | null;
    campaignId?: string | null;
    events: number;
    processed: number;
    duplicate: number;
    failed: number;
    booked: number;
    lastEventAt?: string | null;
  }[];
  events: {
    id: string;
    metaLeadId: string;
    pageId?: string | null;
    formId?: string | null;
    adId?: string | null;
    campaignId?: string | null;
    leadId?: string | null;
    leadName?: string | null;
    leadSource?: string | null;
    leadStatus?: string | null;
    ownerName?: string | null;
    status: string;
    errorMessage?: string | null;
    createdAt: string;
    processedAt?: string | null;
  }[];
};

export type AutomationWorkflowsOverview = {
  outbox: {
    pending: number;
    processing: number;
    processed24h: number;
    failed: number;
  };
  runs: {
    running: number;
    waiting: number;
    succeeded7d: number;
    failed7d: number;
    openFailures: number;
  };
  workflows: {
    id: string;
    slug: string;
    name: string;
    description?: string | null;
    versionNumber?: number | null;
    status?: string | null;
    publishedAt?: string | null;
    triggerKind?: string | null;
    triggerSummary?: string | null;
    stepCount: number;
    steps: { id: string; order: number; action: string; summary: string }[];
    totalRuns: number;
    runningCount: number;
    waitingCount: number;
    succeeded7d: number;
    failed7d: number;
    openFailures: number;
    lastRunAt?: string | null;
  }[];
};

export type AutomationWorkflowRun = {
  id: string;
  workflowId: string;
  entity: string;
  subjectId: string;
  subjectLabel: string;
  triggerEvent: string;
  status: string;
  position?: string | null;
  lastError?: string | null;
  startedAt: string;
  finishedAt?: string | null;
};

export type AutomationWorkflowFailure = {
  id: string;
  runId: string;
  stepId?: string | null;
  workflowId: string;
  workflowSlug?: string | null;
  workflowName?: string | null;
  entity: string;
  subjectId: string;
  subjectLabel: string;
  error: string;
  attempts: number;
  status: string;
  createdAt: string;
};

export type CampaignRecipientRow = {
  id: string;
  leadId: string;
  mobile?: string;
  email?: string;
  customerName: string;
  status: string;
  skipReason?: string | null;
  errorMessage?: string | null;
  providerRef?: string | null;
  attempts: number;
  createdAt: string;
  processedAt?: string | null;
};

export type MatchedTripSummary = {
  id: string;
  name: string;
  category: string;
  bookingType: "FIXED_BATCH" | "CUSTOM_FIT";
  baseCost: number;
  durationDays: number;
  exactNameMatch: boolean;
};

export type BatchMatchOption = {
  batchId: string;
  tripId: string;
  tripName: string;
  tripCategory: string;
  bookingType: "FIXED_BATCH" | "CUSTOM_FIT";
  departureDate: string;
  returnDate: string;
  durationDays: number;
  pricePerPerson: number;
  estimatedTotal: number;
  dateDeltaDays: number;
  maxCapacity: number;
  minCapacity: number;
  seatsBooked: number;
  available: number;
  fillPercent: number;
  capacityColor: "GREEN" | "AMBER" | "RED" | string;
  guideName?: string | null;
  status: string;
  canFitParty: boolean;
  alreadyPreferred: boolean;
  exactDateMatch: boolean;
  waitlistCount: number;
  matchScore: number;
  recommendation: string;
};

export type LeadBatchMatchResponse = {
  leadId?: string | null;
  customerName?: string | null;
  destination?: string | null;
  currentTripId?: string | null;
  preferredBatchId?: string | null;
  requestedTravelDate?: string | null;
  dateFlexibilityDays: number;
  numPersons: number;
  hasExactOpenMatch: boolean;
  suggestNewBatchCreation: boolean;
  suggestedTrips: MatchedTripSummary[];
  matches: BatchMatchOption[];
};

export type AssignLeadBatchPayload = {
  batchId?: string | null;
  dateFlexibilityDays?: number;
  syncTravelDate?: boolean;
  notes?: string;
};

export type ConvertLeadToBatchPayload = {
  tripId?: string;
  batchId?: string;
  travelDate?: string;
  numTravellers?: number;
  discountAmount?: number;
  confirmImmediately?: boolean;
  waitlistIfFull?: boolean;
  notes?: string;
  travellers?: {
    fullName: string;
    age?: number;
    gender?: string;
    phone?: string;
    medicalCertRequired?: boolean;
  }[];
};

export type ConvertLeadToBatchResponse = {
  converted: boolean;
  waitlisted: boolean;
  outcomeMessage: string;
  booking?: Booking | null;
  waitlistEntry?: BatchWaitlistEntry | null;
  lead: Lead;
};

export type BookingTransferBatchPayload = {
  targetBatchId: string;
  switchTrip?: boolean;
  reason?: string;
};

export type BatchWaitlistEntry = {
  id: string;
  batchId: string;
  leadId?: string | null;
  customerName: string;
  mobileNumber: string;
  email?: string | null;
  numSeats: number;
  priorityScore: number;
  status: "WAITING" | "OFFERED" | "PROMOTED" | "EXPIRED" | "CANCELLED";
  notes?: string | null;
  ownerId?: string | null;
  ownerName?: string | null;
  canPromoteNow: boolean;
  offeredAt?: string | null;
  promotedBookingId?: string | null;
  createdAt?: string | null;
};

export type BatchWaitlistCreatePayload = {
  leadId?: string;
  customerName?: string;
  mobileNumber?: string;
  email?: string;
  numSeats?: number;
  notes?: string;
};

export type BatchOperationsUpdatePayload = {
  minCapacity?: number;
  baseCamp?: string;
  permitStatus?: "NOT_STARTED" | "APPLIED" | "APPROVED" | "NOT_REQUIRED";
  hotelStatus?: "NOT_ARRANGED" | "PENDING" | "CONFIRMED";
  transportStatus?: "NOT_ARRANGED" | "PENDING" | "CONFIRMED";
  briefingStatus?: "PENDING" | "SENT" | "COMPLETED";
  supportStaff?: string;
  roomingCutoffDate?: string;
  paymentCutoffDate?: string;
  transportCutoffDate?: string;
  dispatchNotes?: string;
  closeoutNotes?: string;
};

export type BatchLifecyclePayload = {
  notes?: string;
  notifyTravellers?: boolean;
};

export type BatchCommandCenter = {
  batch: {
    id: string;
    tripId: string;
    tripName: string;
    tripCategory: string;
    tripDifficulty?: string | null;
    durationDays: number;
    departureDate: string;
    returnDate: string;
    maxCapacity: number;
    minCapacity: number;
    seatsBooked: number;
    available: number;
    fillPercent: number;
    capacityColor: string;
    belowMinCapacity: boolean;
    status: string;
    guideId?: string | null;
    guideName?: string | null;
    guidePhone?: string | null;
    transportPlan?: string | null;
    baseCamp?: string | null;
    permitStatus: "NOT_STARTED" | "APPLIED" | "APPROVED" | "NOT_REQUIRED";
    hotelStatus: "NOT_ARRANGED" | "PENDING" | "CONFIRMED";
    transportStatus: "NOT_ARRANGED" | "PENDING" | "CONFIRMED";
    briefingStatus: "PENDING" | "SENT" | "COMPLETED";
    supportStaff?: string | null;
    roomingCutoffDate?: string | null;
    paymentCutoffDate?: string | null;
    transportCutoffDate?: string | null;
    departedAt?: string | null;
    completedAt?: string | null;
    dispatchNotes?: string | null;
    closeoutNotes?: string | null;
  };
  trip: {
    baseCost: number;
    itinerary?: string | null;
    inclusions?: string | null;
    exclusions?: string | null;
  };
  readiness: {
    scorePercent: number;
    readyToDepart: boolean;
    blockers: string[];
  };
  financials: {
    confirmedNetRevenue: number;
    quotationPipelineRevenue: number;
    collectedAmount: number;
    outstandingBalance: number;
    activeHoldsCount: number;
    heldSeatsCount: number;
  };
  compliance: {
    batchId: string;
    tripId: string;
    tripName: string;
    departureDate: string;
    readyThresholdPercent: number;
    totalRequired: number;
    totalVerified: number;
    compliancePercent: number;
    color: string;
    readyForDeparture: boolean;
    remainingItems: number;
    travellers: {
      travellerId: string;
      fullName: string;
      age?: number | null;
      bookingId: string;
      requiredCount: number;
      verifiedCount: number;
      compliancePercent: number;
      color: string;
      items: {
        item: "ID_PROOF" | "MEDICAL_FITNESS" | "EMERGENCY_CONTACT" | "MINOR_CONSENT";
        required: boolean;
        status: "MISSING" | "IN_PROGRESS" | "VERIFIED";
        documentId?: string | null;
      }[];
    }[];
  };
  bookings: {
    bookingId: string;
    bookingRef: string;
    status: "QUOTATION" | "CONFIRMED" | "COMPLETED" | "CANCELLED";
    customerId: string;
    customerName: string;
    customerMobile?: string | null;
    customerEmail?: string | null;
    leadId?: string | null;
    numTravellers: number;
    netAmount: number;
    paidAmount: number;
    balanceAmount: number;
    paymentStatus: string;
    handoffId?: string | null;
    opsRef?: string | null;
    hotelStatus?: string | null;
    transportStatus?: string | null;
    holdStatus?: string | null;
    holdExpiresAt?: string | null;
    travellers: {
      id: string;
      fullName: string;
      age?: number | null;
      gender?: string | null;
      phone?: string | null;
      medicalCertRequired: boolean;
    }[];
    createdAt?: string | null;
  }[];
  matchedLeads: {
    leadId: string;
    customerName: string;
    mobileNumber: string;
    email?: string | null;
    status: string;
    heat: string;
    travelDate?: string | null;
    dateFlexibilityDays: number;
    dateDeltaDays: number;
    numPersons: number;
    budget?: number | null;
    ownerId?: string | null;
    ownerName?: string | null;
    preferredForThisBatch: boolean;
    fitsRemainingSeats: boolean;
  }[];
  waitlist: BatchWaitlistEntry[];
};

export type BatchLeadDemandResponse = {
  totalUpcomingBatches: number;
  totalOpenSeats: number;
  totalPipelineLeadSeats: number;
  totalWaitlistSeats: number;
  unmatchedDateReadyLeadsCount: number;
  batchDemands: {
    batchId: string;
    tripId: string;
    tripName: string;
    departureDate: string;
    status: string;
    maxCapacity: number;
    minCapacity: number;
    seatsBooked: number;
    available: number;
    fillPercent: number;
    capacityColor: string;
    belowMinCapacity: boolean;
    matchedLeadsCount: number;
    matchedLeadsSeats: number;
    waitlistCount: number;
    waitlistSeats: number;
    projectedFillPercent: number;
  }[];
  unmatchedReadyLeads: {
    leadId: string;
    customerName: string;
    mobileNumber: string;
    status: string;
    heat: string;
    tripId?: string | null;
    tripNameOrDestination: string;
    requestedTravelDate?: string | null;
    numPersons: number;
    budget?: number | null;
    ownerName?: string | null;
    closestBatchId?: string | null;
    closestBatchDate?: string | null;
    closestBatchAvailable?: number | null;
    closestDeltaDays?: number | null;
    canScheduleExactBatch: boolean;
  }[];
};

export type BatchBroadcastPayload = {
  audience: "CONFIRMED_TRAVELLERS" | "ALL_BOOKINGS" | "WAITLIST";
  channel: "WHATSAPP" | "EMAIL";
  subject?: string;
  message: string;
};

export type BatchBroadcastResponse = {
  totalTargeted: number;
  sentCount: number;
  blockedCount: number;
  skippedNoContact: number;
  recipientOutcomes: string[];
};