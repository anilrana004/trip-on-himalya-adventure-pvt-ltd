-- =====================================================================
-- Trip On Himalaya CRM — V57 Lead-to-Batch & End-to-End Batch Operations
-- 1) Lead date readiness: preferred_batch_id + date_flexibility_days
-- 2) Batch real operations, cutoff dates, min viable capacity, and
--    expanded lifecycle status (IN_PROGRESS, COMPLETED)
-- 3) Per-departure waitlist queue with priority ordering & promotion link
-- =====================================================================

-- 1) Lead preferred departure & date flexibility window
ALTER TABLE leads
    ADD COLUMN IF NOT EXISTS preferred_batch_id uuid NULL REFERENCES batches(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS date_flexibility_days integer NOT NULL DEFAULT 7;

ALTER TABLE leads DROP CONSTRAINT IF EXISTS leads_date_flexibility_check;
ALTER TABLE leads ADD CONSTRAINT leads_date_flexibility_check
    CHECK (date_flexibility_days >= 0 AND date_flexibility_days <= 90);

CREATE INDEX IF NOT EXISTS idx_leads_preferred_batch
    ON leads(preferred_batch_id)
    WHERE deleted_at IS NULL AND preferred_batch_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_leads_travel_date
    ON leads(travel_date)
    WHERE deleted_at IS NULL AND travel_date IS NOT NULL;

-- 2) Expand batch lifecycle statuses & add real operations / cut-off metadata
ALTER TABLE batches DROP CONSTRAINT IF EXISTS batches_status_check;
ALTER TABLE batches ADD CONSTRAINT batches_status_check CHECK (status IN
    ('OPEN', 'CLOSED', 'CANCELLED', 'READY_FOR_DEPARTURE', 'IN_PROGRESS', 'COMPLETED'));

ALTER TABLE batches
    ADD COLUMN IF NOT EXISTS min_capacity integer NOT NULL DEFAULT 6,
    ADD COLUMN IF NOT EXISTS base_camp varchar(120),
    ADD COLUMN IF NOT EXISTS permit_status varchar(20) NOT NULL DEFAULT 'NOT_STARTED',
    ADD COLUMN IF NOT EXISTS hotel_status varchar(20) NOT NULL DEFAULT 'NOT_ARRANGED',
    ADD COLUMN IF NOT EXISTS transport_status varchar(20) NOT NULL DEFAULT 'NOT_ARRANGED',
    ADD COLUMN IF NOT EXISTS briefing_status varchar(20) NOT NULL DEFAULT 'PENDING',
    ADD COLUMN IF NOT EXISTS support_staff text,
    ADD COLUMN IF NOT EXISTS rooming_cutoff_date date,
    ADD COLUMN IF NOT EXISTS payment_cutoff_date date,
    ADD COLUMN IF NOT EXISTS transport_cutoff_date date,
    ADD COLUMN IF NOT EXISTS departed_at timestamptz,
    ADD COLUMN IF NOT EXISTS completed_at timestamptz,
    ADD COLUMN IF NOT EXISTS dispatch_notes text,
    ADD COLUMN IF NOT EXISTS closeout_notes text;

ALTER TABLE batches DROP CONSTRAINT IF EXISTS batches_min_capacity_check;
ALTER TABLE batches ADD CONSTRAINT batches_min_capacity_check CHECK (min_capacity >= 1);

ALTER TABLE batches DROP CONSTRAINT IF EXISTS batches_permit_status_check;
ALTER TABLE batches ADD CONSTRAINT batches_permit_status_check
    CHECK (permit_status IN ('NOT_STARTED', 'APPLIED', 'APPROVED', 'NOT_REQUIRED'));

ALTER TABLE batches DROP CONSTRAINT IF EXISTS batches_hotel_status_check;
ALTER TABLE batches ADD CONSTRAINT batches_hotel_status_check
    CHECK (hotel_status IN ('NOT_ARRANGED', 'PENDING', 'CONFIRMED'));

ALTER TABLE batches DROP CONSTRAINT IF EXISTS batches_transport_status_check;
ALTER TABLE batches ADD CONSTRAINT batches_transport_status_check
    CHECK (transport_status IN ('NOT_ARRANGED', 'PENDING', 'CONFIRMED'));

ALTER TABLE batches DROP CONSTRAINT IF EXISTS batches_briefing_status_check;
ALTER TABLE batches ADD CONSTRAINT batches_briefing_status_check
    CHECK (briefing_status IN ('PENDING', 'SENT', 'COMPLETED'));

-- 3) Per-departure waitlist queue
CREATE TABLE IF NOT EXISTS batch_waitlist (
    id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    batch_id            uuid NOT NULL REFERENCES batches(id) ON DELETE CASCADE,
    lead_id             uuid NULL REFERENCES leads(id) ON DELETE SET NULL,
    customer_name       varchar(200) NOT NULL,
    mobile_number       varchar(30) NOT NULL,
    email               varchar(255),
    num_seats           integer NOT NULL CHECK (num_seats >= 1 AND num_seats <= 50),
    priority_score      integer NOT NULL DEFAULT 10,
    status              varchar(20) NOT NULL DEFAULT 'WAITING'
        CHECK (status IN ('WAITING', 'OFFERED', 'PROMOTED', 'EXPIRED', 'CANCELLED')),
    notes               text,
    owner_id            uuid REFERENCES users(id) ON DELETE SET NULL,
    offered_at          timestamptz,
    promoted_booking_id uuid REFERENCES bookings(id) ON DELETE SET NULL,
    created_at          timestamptz NOT NULL DEFAULT now(),
    updated_at          timestamptz NOT NULL DEFAULT now(),
    version             bigint NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_batch_waitlist_queue
    ON batch_waitlist(batch_id, status, priority_score DESC, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_batch_waitlist_lead
    ON batch_waitlist(lead_id)
    WHERE lead_id IS NOT NULL;
