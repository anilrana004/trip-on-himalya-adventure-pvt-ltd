package com.securetravels.crm.marketing;

import com.securetravels.crm.common.exception.BadRequestException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

@Service
public class MarketingAnalyticsService {

    private static final ZoneId IST = ZoneId.of("Asia/Kolkata");

    private final JdbcTemplate jdbc;

    public MarketingAnalyticsService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public record WindowBounds(String range, Instant from, Instant to) {}

    public WindowBounds resolveWindow(String range, LocalDate from, LocalDate to) {
        if (from != null || to != null) {
            LocalDate start = from != null ? from : LocalDate.now(IST).minusDays(30);
            LocalDate end = to != null ? to : LocalDate.now(IST);
            if (end.isBefore(start)) {
                throw new BadRequestException("'to' date cannot be before 'from' date");
            }
            Instant startInst = start.atStartOfDay(IST).toInstant();
            Instant endInst = end.plusDays(1).atStartOfDay(IST).toInstant();
            return new WindowBounds("custom", startInst, endInst);
        }
        String r = range == null || range.isBlank() ? "all" : range.trim().toLowerCase(Locale.ROOT);
        Instant now = Instant.now();
        return switch (r) {
            case "7d" -> new WindowBounds("7d", now.minus(7, ChronoUnit.DAYS), null);
            case "30d" -> new WindowBounds("30d", now.minus(30, ChronoUnit.DAYS), null);
            case "90d" -> new WindowBounds("90d", now.minus(90, ChronoUnit.DAYS), null);
            case "this_month" -> new WindowBounds("this_month",
                    LocalDate.now(IST).withDayOfMonth(1).atStartOfDay(IST).toInstant(), null);
            case "all" -> new WindowBounds("all", null, null);
            default -> new WindowBounds("30d", now.minus(30, ChronoUnit.DAYS), null);
        };
    }

    @Transactional(readOnly = true)
    public MarketingOverviewResponse getOverview(String range, LocalDate from, LocalDate to) {
        WindowBounds bounds = resolveWindow(range, from, to);
        Timestamp tsFrom = bounds.from() == null ? null : Timestamp.from(bounds.from());
        Timestamp tsTo = bounds.to() == null ? null : Timestamp.from(bounds.to());

        String channelSql = """
                WITH first_calls AS (
                    SELECT lead_id, MIN(created_at) AS first_call_at
                      FROM lead_call_attempts
                     GROUP BY lead_id
                ),
                lead_bookings AS (
                    SELECT b.lead_id,
                           COALESCE(SUM(GREATEST(0, b.total_amount - b.discount_amount))
                               FILTER (WHERE b.status IN ('CONFIRMED', 'COMPLETED')), 0) AS booked_revenue
                      FROM bookings b
                     WHERE b.lead_id IS NOT NULL
                     GROUP BY b.lead_id
                ),
                lead_payments AS (
                    SELECT b.lead_id,
                           COALESCE(SUM(p.amount) FILTER (WHERE p.status = 'COMPLETED'), 0) AS collected_revenue
                      FROM bookings b
                      JOIN payments p ON p.booking_id = b.id
                     WHERE b.lead_id IS NOT NULL
                       AND b.status IN ('CONFIRMED', 'COMPLETED')
                     GROUP BY b.lead_id
                ),
                scoped_leads AS (
                    SELECT l.id,
                           l.source,
                           l.status,
                           l.budget,
                           l.call_count,
                           l.last_contacted_at,
                           l.created_at,
                           COALESCE(fc.first_call_at, l.last_contacted_at) AS first_touch_at,
                           COALESCE(lb.booked_revenue, 0) AS booked_revenue,
                           COALESCE(lp.collected_revenue, 0) AS collected_revenue,
                           CASE
                               WHEN COALESCE(lb.booked_revenue, 0) = 0
                                    AND l.status IN ('NEW', 'INTERESTED', 'QUOTATION_SENT')
                               THEN COALESCE(o.expected_value, l.budget, 0)
                               ELSE 0
                           END AS pipeline_value
                      FROM leads l
                      LEFT JOIN first_calls fc ON fc.lead_id = l.id
                      LEFT JOIN lead_bookings lb ON lb.lead_id = l.id
                      LEFT JOIN lead_payments lp ON lp.lead_id = l.id
                      LEFT JOIN opportunities o ON o.lead_id = l.id AND o.status = 'OPEN'
                     WHERE l.deleted_at IS NULL
                       AND (CAST(? AS timestamptz) IS NULL OR l.created_at >= ?)
                       AND (CAST(? AS timestamptz) IS NULL OR l.created_at < ?)
                )
                SELECT source,
                       COUNT(*) AS total,
                       COUNT(*) FILTER (WHERE status IN ('NEW', 'INTERESTED') AND booked_revenue = 0) AS open_cnt,
                       COUNT(*) FILTER (WHERE call_count > 0 OR last_contacted_at IS NOT NULL OR status <> 'NEW' OR booked_revenue > 0) AS contacted_cnt,
                       COUNT(*) FILTER (WHERE status = 'INTERESTED' AND booked_revenue = 0) AS interested_cnt,
                       COUNT(*) FILTER (WHERE status = 'QUOTATION_SENT' AND booked_revenue = 0) AS quoted_cnt,
                       COUNT(*) FILTER (WHERE status = 'BOOKING_CONFIRMED' OR booked_revenue > 0) AS booked_cnt,
                       COUNT(*) FILTER (WHERE status = 'LOST') AS lost_cnt,
                       COALESCE(SUM(pipeline_value), 0) AS pipeline_value,
                       COALESCE(SUM(booked_revenue), 0) AS booked_revenue,
                       COALESCE(SUM(collected_revenue), 0) AS collected_revenue,
                       AVG(
                           CASE
                               WHEN first_touch_at IS NOT NULL AND first_touch_at >= created_at
                               THEN LEAST(43200.0, EXTRACT(EPOCH FROM (first_touch_at - created_at)) / 60.0)
                               ELSE NULL
                           END
                       ) AS avg_response_minutes
                  FROM scoped_leads
                 GROUP BY source
                 ORDER BY total DESC, booked_revenue DESC
                """;

        List<ChannelFunnelRow> channels = jdbc.query(channelSql,
                (rs, rowNum) -> {
                    long leadsCount = rs.getLong("total");
                    long openCnt = rs.getLong("open_cnt");
                    long contactedCnt = rs.getLong("contacted_cnt");
                    long interestedCnt = rs.getLong("interested_cnt");
                    long quotedCnt = rs.getLong("quoted_cnt");
                    long bookedCnt = rs.getLong("booked_cnt");
                    long lostCnt = rs.getLong("lost_cnt");
                    BigDecimal pipeline = rs.getBigDecimal("pipeline_value");
                    BigDecimal bookedRev = rs.getBigDecimal("booked_revenue");
                    BigDecimal collectedRev = rs.getBigDecimal("collected_revenue");
                    double avgRespObj = rs.getDouble("avg_response_minutes");
                    Double avgResp = rs.wasNull() ? null : Math.round(avgRespObj * 10.0) / 10.0;
                    return new ChannelFunnelRow(
                            rs.getString("source"),
                            leadsCount,
                            openCnt,
                            contactedCnt,
                            interestedCnt,
                            quotedCnt,
                            bookedCnt,
                            lostCnt,
                            rate(bookedCnt, leadsCount),
                            rate(contactedCnt, leadsCount),
                            pipeline,
                            bookedRev,
                            collectedRev,
                            avgResp);
                },
                tsFrom, tsFrom, tsTo, tsTo);

        long totalLeads = 0, totalOpen = 0, totalContacted = 0, totalQuoted = 0, totalBooked = 0, totalLost = 0;
        BigDecimal totalPipeline = BigDecimal.ZERO;
        BigDecimal totalBookedRevenue = BigDecimal.ZERO;
        BigDecimal totalCollectedRevenue = BigDecimal.ZERO;
        double weightedRespSum = 0;
        long weightedRespCount = 0;

        for (ChannelFunnelRow c : channels) {
            totalLeads += c.leads();
            totalOpen += c.open();
            totalContacted += c.contacted();
            totalQuoted += c.quoted();
            totalBooked += c.booked();
            totalLost += c.lost();
            totalPipeline = totalPipeline.add(c.pipelineValue());
            totalBookedRevenue = totalBookedRevenue.add(c.bookedRevenue());
            totalCollectedRevenue = totalCollectedRevenue.add(c.collectedRevenue());
            if (c.avgResponseMinutes() != null && c.contacted() > 0) {
                weightedRespSum += c.avgResponseMinutes() * c.contacted();
                weightedRespCount += c.contacted();
            }
        }
        Double overallAvgResp = weightedRespCount == 0 ? null
                : Math.round((weightedRespSum / weightedRespCount) * 10.0) / 10.0;

        ToplineFunnel topline = new ToplineFunnel(
                totalLeads, totalOpen, totalContacted, totalQuoted, totalBooked, totalLost,
                rate(totalBooked, totalLeads),
                rate(totalContacted, totalLeads),
                totalPipeline, totalBookedRevenue, totalCollectedRevenue, overallAvgResp);

        String campaignSql = """
                WITH lead_bookings AS (
                    SELECT b.lead_id,
                           COALESCE(SUM(GREATEST(0, b.total_amount - b.discount_amount))
                               FILTER (WHERE b.status IN ('CONFIRMED', 'COMPLETED')), 0) AS booked_revenue
                      FROM bookings b
                     WHERE b.lead_id IS NOT NULL
                     GROUP BY b.lead_id
                )
                SELECT COALESCE(
                           NULLIF(TRIM(l.utm_campaign), ''),
                           NULLIF(TRIM(l.meta_campaign_id), ''),
                           NULLIF(TRIM(l.meta_form_id), ''),
                           'UNTAGGED'
                       ) AS campaign_key,
                       l.source,
                       MAX(NULLIF(TRIM(l.utm_source), '')) AS utm_source,
                       MAX(NULLIF(TRIM(l.utm_medium), '')) AS utm_medium,
                       MAX(NULLIF(TRIM(l.meta_campaign_id), '')) AS meta_campaign_id,
                       MAX(NULLIF(TRIM(l.meta_form_id), '')) AS meta_form_id,
                       COUNT(*) AS leads_cnt,
                       COUNT(*) FILTER (WHERE l.status IN ('NEW', 'INTERESTED') AND COALESCE(lb.booked_revenue, 0) = 0) AS open_cnt,
                       COUNT(*) FILTER (WHERE l.status = 'QUOTATION_SENT' AND COALESCE(lb.booked_revenue, 0) = 0) AS quoted_cnt,
                       COUNT(*) FILTER (WHERE l.status = 'BOOKING_CONFIRMED' OR COALESCE(lb.booked_revenue, 0) > 0) AS booked_cnt,
                       COUNT(*) FILTER (WHERE l.status = 'LOST') AS lost_cnt,
                       COALESCE(SUM(
                           CASE
                               WHEN COALESCE(lb.booked_revenue, 0) = 0
                                    AND l.status IN ('NEW', 'INTERESTED', 'QUOTATION_SENT')
                               THEN COALESCE(o.expected_value, l.budget, 0)
                               ELSE 0
                           END
                       ), 0) AS pipeline_value,
                       COALESCE(SUM(COALESCE(lb.booked_revenue, 0)), 0) AS booked_revenue,
                       MAX(l.created_at) AS last_lead_at
                  FROM leads l
                  LEFT JOIN lead_bookings lb ON lb.lead_id = l.id
                  LEFT JOIN opportunities o ON o.lead_id = l.id AND o.status = 'OPEN'
                 WHERE l.deleted_at IS NULL
                   AND (CAST(? AS timestamptz) IS NULL OR l.created_at >= ?)
                   AND (CAST(? AS timestamptz) IS NULL OR l.created_at < ?)
                 GROUP BY campaign_key, l.source
                 ORDER BY leads_cnt DESC, booked_revenue DESC
                 LIMIT 50
                """;

        List<CampaignAttributionRow> campaigns = jdbc.query(campaignSql,
                (rs, rowNum) -> {
                    long lCount = rs.getLong("leads_cnt");
                    long bCount = rs.getLong("booked_cnt");
                    Timestamp lastTs = rs.getTimestamp("last_lead_at");
                    return new CampaignAttributionRow(
                            rs.getString("campaign_key"),
                            rs.getString("source"),
                            rs.getString("utm_source"),
                            rs.getString("utm_medium"),
                            rs.getString("meta_campaign_id"),
                            rs.getString("meta_form_id"),
                            lCount,
                            rs.getLong("open_cnt"),
                            rs.getLong("quoted_cnt"),
                            bCount,
                            rs.getLong("lost_cnt"),
                            rate(bCount, lCount),
                            rs.getBigDecimal("pipeline_value"),
                            rs.getBigDecimal("booked_revenue"),
                            lastTs == null ? null : lastTs.toInstant());
                },
                tsFrom, tsFrom, tsTo, tsTo);

        String dailySql = """
                SELECT DATE(l.created_at AT TIME ZONE 'Asia/Kolkata') AS day,
                       COUNT(*) AS leads_cnt,
                       COUNT(*) FILTER (
                           WHERE l.status = 'BOOKING_CONFIRMED'
                              OR EXISTS (
                                  SELECT 1 FROM bookings b
                                   WHERE b.lead_id = l.id
                                     AND b.status IN ('CONFIRMED', 'COMPLETED')
                              )
                       ) AS booked_cnt
                  FROM leads l
                 WHERE l.deleted_at IS NULL
                   AND l.created_at >= COALESCE(CAST(? AS timestamptz), now() - interval '30 days')
                   AND (CAST(? AS timestamptz) IS NULL OR l.created_at < ?)
                 GROUP BY day
                 ORDER BY day ASC
                """;

        List<DailyTrendRow> daily = jdbc.query(dailySql,
                (rs, rowNum) -> new DailyTrendRow(
                        rs.getObject("day", LocalDate.class),
                        rs.getLong("leads_cnt"),
                        rs.getLong("booked_cnt")),
                tsFrom, tsTo, tsTo);

        return new MarketingOverviewResponse(bounds.range(), bounds.from(), bounds.to(), topline, channels, campaigns, daily);
    }

    @Transactional(readOnly = true)
    public CampaignLeadsPage listCampaignLeads(String source, String campaignKey, String status, String heat,
                                               String search, String range, LocalDate from, LocalDate to,
                                               int page, int size) {
        WindowBounds bounds = resolveWindow(range, from, to);
        Timestamp tsFrom = bounds.from() == null ? null : Timestamp.from(bounds.from());
        Timestamp tsTo = bounds.to() == null ? null : Timestamp.from(bounds.to());
        int clampedSize = Math.min(Math.max(size, 1), 100);
        int clampedPage = Math.max(page, 0);
        int offset = clampedPage * clampedSize;

        String src = blankToNull(source);
        String camp = blankToNull(campaignKey);
        String st = blankToNull(status);
        String ht = blankToNull(heat);
        String q = blankToNull(search);

        String where = """
                 WHERE l.deleted_at IS NULL
                   AND (CAST(? AS varchar) IS NULL OR l.source = ?)
                   AND (CAST(? AS varchar) IS NULL OR COALESCE(
                            NULLIF(TRIM(l.utm_campaign), ''),
                            NULLIF(TRIM(l.meta_campaign_id), ''),
                            NULLIF(TRIM(l.meta_form_id), ''),
                            'UNTAGGED'
                        ) = ?)
                   AND (CAST(? AS varchar) IS NULL OR l.status = ?)
                   AND (CAST(? AS varchar) IS NULL OR l.heat = ?)
                   AND (CAST(? AS timestamptz) IS NULL OR l.created_at >= ?)
                   AND (CAST(? AS timestamptz) IS NULL OR l.created_at < ?)
                   AND (CAST(? AS varchar) IS NULL
                        OR LOWER(l.customer_name) LIKE LOWER('%' || ? || '%')
                        OR l.mobile_digits LIKE '%' || ? || '%'
                        OR LOWER(COALESCE(l.email, '')) LIKE LOWER('%' || ? || '%')
                        OR LOWER(COALESCE(l.destination, '')) LIKE LOWER('%' || ? || '%')
                        OR LOWER(COALESCE(l.utm_campaign, '')) LIKE LOWER('%' || ? || '%'))
                """;

        String countSql = "SELECT COUNT(*) FROM leads l " + where;
        Long total = jdbc.queryForObject(countSql, Long.class,
                src, src,
                camp, camp,
                st, st,
                ht, ht,
                tsFrom, tsFrom,
                tsTo, tsTo,
                q, q, q, q, q, q);
        long totalElements = total == null ? 0L : total;

        String rowSql = """
                WITH lead_bookings AS (
                    SELECT b.lead_id,
                           MAX(b.booking_ref) FILTER (WHERE b.status IN ('CONFIRMED', 'COMPLETED')) AS booking_ref,
                           COALESCE(SUM(GREATEST(0, b.total_amount - b.discount_amount))
                               FILTER (WHERE b.status IN ('CONFIRMED', 'COMPLETED')), 0) AS booked_revenue
                      FROM bookings b
                     WHERE b.lead_id IS NOT NULL
                     GROUP BY b.lead_id
                )
                SELECT l.id,
                       l.customer_name,
                       l.mobile_number,
                       l.whatsapp_number,
                       l.email,
                       l.source,
                       l.status,
                       l.heat,
                       COALESCE(t.name, l.destination) AS resolved_destination,
                       l.trip_id,
                       l.budget,
                       l.owner_id,
                       u.full_name AS owner_name,
                       l.consent_given,
                       l.call_count,
                       l.last_contacted_at,
                       l.follow_up_date,
                       l.follow_up_at,
                       l.utm_source,
                       l.utm_medium,
                       l.utm_campaign,
                       l.utm_content,
                       l.landing_page,
                       l.meta_campaign_id,
                       l.meta_ad_id,
                       l.meta_form_id,
                       lb.booking_ref,
                       COALESCE(lb.booked_revenue, 0) AS booked_revenue,
                       l.created_at
                  FROM leads l
                  LEFT JOIN users u ON u.id = l.owner_id
                  LEFT JOIN trips t ON t.id = l.trip_id
                  LEFT JOIN lead_bookings lb ON lb.lead_id = l.id
                """ + where + """
                 ORDER BY l.created_at DESC
                 LIMIT ? OFFSET ?
                """;

        List<CampaignLeadRow> rows = jdbc.query(rowSql,
                (rs, rowNum) -> new CampaignLeadRow(
                        rs.getObject("id", UUID.class),
                        rs.getString("customer_name"),
                        rs.getString("mobile_number"),
                        rs.getString("whatsapp_number"),
                        rs.getString("email"),
                        rs.getString("source"),
                        rs.getString("status"),
                        rs.getString("heat"),
                        rs.getString("resolved_destination"),
                        rs.getObject("trip_id", UUID.class),
                        rs.getBigDecimal("budget"),
                        rs.getObject("owner_id", UUID.class),
                        rs.getString("owner_name"),
                        rs.getBoolean("consent_given"),
                        rs.getInt("call_count"),
                        toInstant(rs.getTimestamp("last_contacted_at")),
                        rs.getObject("follow_up_date", LocalDate.class),
                        toInstant(rs.getTimestamp("follow_up_at")),
                        rs.getString("utm_source"),
                        rs.getString("utm_medium"),
                        rs.getString("utm_campaign"),
                        rs.getString("utm_content"),
                        rs.getString("landing_page"),
                        rs.getString("meta_campaign_id"),
                        rs.getString("meta_ad_id"),
                        rs.getString("meta_form_id"),
                        rs.getString("booking_ref"),
                        rs.getBigDecimal("booked_revenue"),
                        toInstant(rs.getTimestamp("created_at"))),
                src, src,
                camp, camp,
                st, st,
                ht, ht,
                tsFrom, tsFrom,
                tsTo, tsTo,
                q, q, q, q, q, q,
                clampedSize, offset);

        int totalPages = Math.max(1, (int) Math.ceil((double) totalElements / clampedSize));
        return new CampaignLeadsPage(rows, totalElements, totalPages, clampedPage, clampedSize);
    }

    @Transactional(readOnly = true)
    public LandingPagesReportResponse getLandingPagesReport(String range, LocalDate from, LocalDate to) {
        WindowBounds bounds = resolveWindow(range, from, to);
        Timestamp tsFrom = bounds.from() == null ? null : Timestamp.from(bounds.from());
        Timestamp tsTo = bounds.to() == null ? null : Timestamp.from(bounds.to());

        String sql = """
                WITH lead_bookings AS (
                    SELECT b.lead_id,
                           COALESCE(SUM(GREATEST(0, b.total_amount - b.discount_amount))
                               FILTER (WHERE b.status IN ('CONFIRMED', 'COMPLETED')), 0) AS booked_revenue
                      FROM bookings b
                     WHERE b.lead_id IS NOT NULL
                     GROUP BY b.lead_id
                ),
                matched_leads AS (
                    SELECT l.id,
                           l.status,
                           l.budget,
                           l.call_count,
                           l.last_contacted_at,
                           l.created_at,
                           COALESCE(
                               l.trip_id,
                               (SELECT t2.id FROM trips t2
                                 WHERE LOWER(TRIM(t2.slug)) = LOWER(TRIM(COALESCE(l.destination, '')))
                                    OR LOWER(TRIM(t2.name)) = LOWER(TRIM(COALESCE(l.destination, '')))
                                 ORDER BY t2.is_active DESC, t2.created_at ASC
                                 LIMIT 1)
                           ) AS matched_trip_id,
                           COALESCE(lb.booked_revenue, 0) AS booked_revenue,
                           CASE
                               WHEN COALESCE(lb.booked_revenue, 0) = 0
                                    AND l.status IN ('NEW', 'INTERESTED', 'QUOTATION_SENT')
                               THEN COALESCE(o.expected_value, l.budget, 0)
                               ELSE 0
                           END AS pipeline_value
                      FROM leads l
                      LEFT JOIN lead_bookings lb ON lb.lead_id = l.id
                      LEFT JOIN opportunities o ON o.lead_id = l.id AND o.status = 'OPEN'
                     WHERE l.deleted_at IS NULL
                       AND (l.source IN ('WEBSITE', 'STOREFRONT')
                            OR (l.landing_page IS NOT NULL AND TRIM(l.landing_page) <> ''))
                       AND (CAST(? AS timestamptz) IS NULL OR l.created_at >= ?)
                       AND (CAST(? AS timestamptz) IS NULL OR l.created_at < ?)
                ),
                trip_stats AS (
                    SELECT matched_trip_id AS trip_id,
                           COUNT(*) AS enquiries,
                           COUNT(*) FILTER (WHERE status IN ('NEW', 'INTERESTED') AND booked_revenue = 0) AS open_cnt,
                           COUNT(*) FILTER (WHERE call_count > 0 OR last_contacted_at IS NOT NULL OR status <> 'NEW' OR booked_revenue > 0) AS contacted_cnt,
                           COUNT(*) FILTER (WHERE status = 'QUOTATION_SENT' AND booked_revenue = 0) AS quoted_cnt,
                           COUNT(*) FILTER (WHERE status = 'BOOKING_CONFIRMED' OR booked_revenue > 0) AS booked_cnt,
                           COUNT(*) FILTER (WHERE status = 'LOST') AS lost_cnt,
                           COALESCE(SUM(pipeline_value), 0) AS pipeline_value,
                           COALESCE(SUM(booked_revenue), 0) AS booked_revenue,
                           MAX(created_at) AS last_enquiry_at
                      FROM matched_leads
                     GROUP BY matched_trip_id
                ),
                batch_counts AS (
                    SELECT trip_id, COUNT(*) AS cnt
                      FROM batches
                     WHERE status = 'OPEN' AND departure_date >= CURRENT_DATE
                     GROUP BY trip_id
                ),
                review_counts AS (
                    SELECT trip_id, COUNT(*) AS cnt
                      FROM trip_reviews
                     WHERE status = 'PUBLISHED'
                     GROUP BY trip_id
                ),
                faq_counts AS (
                    SELECT trip_id, COUNT(*) AS cnt
                      FROM trip_faqs
                     WHERE published = true
                     GROUP BY trip_id
                )
                SELECT t.id AS trip_id,
                       t.name,
                       t.slug,
                       t.category,
                       t.is_active,
                       t.base_cost,
                       t.duration_days,
                       (t.cover_image_url IS NOT NULL AND TRIM(t.cover_image_url) <> '') AS has_cover,
                       (t.meta_title IS NOT NULL AND TRIM(t.meta_title) <> '') AS has_meta_title,
                       (t.meta_description IS NOT NULL AND TRIM(t.meta_description) <> '') AS has_meta_desc,
                       (t.content_brief IS NOT NULL AND TRIM(t.content_brief) <> '') AS has_brief,
                       COALESCE(bc.cnt, 0) AS upcoming_batches,
                       COALESCE(rc.cnt, 0) AS review_count,
                       COALESCE(fc.cnt, 0) AS faq_count,
                       COALESCE(ts.enquiries, 0) AS enquiries,
                       COALESCE(ts.open_cnt, 0) AS open_cnt,
                       COALESCE(ts.contacted_cnt, 0) AS contacted_cnt,
                       COALESCE(ts.quoted_cnt, 0) AS quoted_cnt,
                       COALESCE(ts.booked_cnt, 0) AS booked_cnt,
                       COALESCE(ts.lost_cnt, 0) AS lost_cnt,
                       COALESCE(ts.pipeline_value, 0) AS pipeline_value,
                       COALESCE(ts.booked_revenue, 0) AS booked_revenue,
                       ts.last_enquiry_at
                  FROM trips t
                  LEFT JOIN trip_stats ts ON ts.trip_id = t.id
                  LEFT JOIN batch_counts bc ON bc.trip_id = t.id
                  LEFT JOIN review_counts rc ON rc.trip_id = t.id
                  LEFT JOIN faq_counts fc ON fc.trip_id = t.id
                 ORDER BY enquiries DESC, booked_revenue DESC, t.name ASC
                """;

        List<LandingPageRow> pages = jdbc.query(sql,
                (rs, rowNum) -> {
                    boolean active = rs.getBoolean("is_active");
                    boolean hasCover = rs.getBoolean("has_cover");
                    boolean hasTitle = rs.getBoolean("has_meta_title");
                    boolean hasDesc = rs.getBoolean("has_meta_desc");
                    boolean hasBrief = rs.getBoolean("has_brief");
                    long upcomingBatches = rs.getLong("upcoming_batches");
                    long reviews = rs.getLong("review_count");
                    long faqs = rs.getLong("faq_count");
                    int readiness = (active ? 20 : 0)
                            + (hasCover ? 20 : 0)
                            + (hasTitle && hasDesc ? 20 : (hasTitle || hasDesc ? 10 : 0))
                            + (hasBrief ? 15 : 0)
                            + (upcomingBatches > 0 ? 15 : 0)
                            + ((reviews > 0 || faqs > 0) ? 10 : 0);

                    long enq = rs.getLong("enquiries");
                    long booked = rs.getLong("booked_cnt");
                    return new LandingPageRow(
                            rs.getObject("trip_id", UUID.class),
                            rs.getString("name"),
                            rs.getString("slug"),
                            rs.getString("category"),
                            active,
                            rs.getBigDecimal("base_cost"),
                            rs.getInt("duration_days"),
                            hasCover,
                            hasTitle,
                            hasDesc,
                            hasBrief,
                            upcomingBatches,
                            reviews,
                            faqs,
                            readiness,
                            enq,
                            rs.getLong("open_cnt"),
                            rs.getLong("contacted_cnt"),
                            rs.getLong("quoted_cnt"),
                            booked,
                            rs.getLong("lost_cnt"),
                            rate(booked, enq),
                            rs.getBigDecimal("pipeline_value"),
                            rs.getBigDecimal("booked_revenue"),
                            toInstant(rs.getTimestamp("last_enquiry_at")));
                },
                tsFrom, tsFrom, tsTo, tsTo);

        String unmatchedSql = """
                WITH lead_bookings AS (
                    SELECT b.lead_id,
                           COALESCE(SUM(GREATEST(0, b.total_amount - b.discount_amount))
                               FILTER (WHERE b.status IN ('CONFIRMED', 'COMPLETED')), 0) AS booked_revenue
                      FROM bookings b
                     WHERE b.lead_id IS NOT NULL
                     GROUP BY b.lead_id
                )
                SELECT COUNT(*) AS cnt,
                       COUNT(*) FILTER (WHERE l.status IN ('NEW', 'INTERESTED') AND COALESCE(lb.booked_revenue, 0) = 0) AS open_cnt,
                       COUNT(*) FILTER (WHERE l.status = 'QUOTATION_SENT' AND COALESCE(lb.booked_revenue, 0) = 0) AS quoted_cnt,
                       COUNT(*) FILTER (WHERE l.status = 'BOOKING_CONFIRMED' OR COALESCE(lb.booked_revenue, 0) > 0) AS booked_cnt,
                       COALESCE(SUM(COALESCE(lb.booked_revenue, 0)), 0) AS booked_revenue
                  FROM leads l
                  LEFT JOIN lead_bookings lb ON lb.lead_id = l.id
                 WHERE l.deleted_at IS NULL
                   AND (l.source IN ('WEBSITE', 'STOREFRONT')
                        OR (l.landing_page IS NOT NULL AND TRIM(l.landing_page) <> ''))
                   AND (CAST(? AS timestamptz) IS NULL OR l.created_at >= ?)
                   AND (CAST(? AS timestamptz) IS NULL OR l.created_at < ?)
                   AND l.trip_id IS NULL
                   AND NOT EXISTS (
                       SELECT 1 FROM trips t
                        WHERE LOWER(TRIM(t.slug)) = LOWER(TRIM(COALESCE(l.destination, '')))
                           OR LOWER(TRIM(t.name)) = LOWER(TRIM(COALESCE(l.destination, '')))
                   )
                """;

        UnmatchedBucket unmatched = jdbc.queryForObject(unmatchedSql,
                (rs, rowNum) -> new UnmatchedBucket(
                        rs.getLong("cnt"),
                        rs.getLong("open_cnt"),
                        rs.getLong("quoted_cnt"),
                        rs.getLong("booked_cnt"),
                        rs.getBigDecimal("booked_revenue")),
                tsFrom, tsFrom, tsTo, tsTo);

        long unmatchedCnt = unmatched == null ? 0 : unmatched.enquiries();
        long totalEnquiries = pages.stream().mapToLong(LandingPageRow::enquiries).sum() + unmatchedCnt;
        long totalOpen = pages.stream().mapToLong(LandingPageRow::open).sum() + (unmatched == null ? 0 : unmatched.open());
        long totalQuoted = pages.stream().mapToLong(LandingPageRow::quoted).sum() + (unmatched == null ? 0 : unmatched.quoted());
        long totalBooked = pages.stream().mapToLong(LandingPageRow::booked).sum() + (unmatched == null ? 0 : unmatched.booked());
        BigDecimal totalRevenue = pages.stream()
                .map(LandingPageRow::bookedRevenue)
                .reduce(unmatched == null ? BigDecimal.ZERO : unmatched.bookedRevenue(), BigDecimal::add);

        LandingPagesSummary summary = new LandingPagesSummary(
                pages.size(),
                pages.stream().filter(LandingPageRow::active).count(),
                pages.stream().filter(p -> p.hasMetaTitle() && p.hasMetaDescription()).count(),
                pages.stream().filter(p -> p.readinessScore() >= 80).count(),
                totalEnquiries,
                totalOpen,
                totalQuoted,
                totalBooked,
                rate(totalBooked, totalEnquiries),
                totalRevenue,
                unmatchedCnt);

        return new LandingPagesReportResponse(bounds.range(), summary, pages);
    }

    @Transactional(readOnly = true)
    public List<CampaignLeadRow> listLandingPageLeads(String tripId, String range, LocalDate from, LocalDate to, int limit) {
        WindowBounds bounds = resolveWindow(range, from, to);
        Timestamp tsFrom = bounds.from() == null ? null : Timestamp.from(bounds.from());
        Timestamp tsTo = bounds.to() == null ? null : Timestamp.from(bounds.to());
        int clamped = Math.min(Math.max(limit, 1), 200);
        boolean unmatchedOnly = "__unmatched".equalsIgnoreCase(tripId) || "unmatched".equalsIgnoreCase(tripId);
        UUID parsedTripId = unmatchedOnly ? null : UUID.fromString(tripId);

        String tripCondition = unmatchedOnly
                ? """
                  AND l.trip_id IS NULL
                  AND NOT EXISTS (
                      SELECT 1 FROM trips t2
                       WHERE LOWER(TRIM(t2.slug)) = LOWER(TRIM(COALESCE(l.destination, '')))
                          OR LOWER(TRIM(t2.name)) = LOWER(TRIM(COALESCE(l.destination, '')))
                  )
                  """
                : """
                  AND COALESCE(
                          l.trip_id,
                          (SELECT t2.id FROM trips t2
                            WHERE LOWER(TRIM(t2.slug)) = LOWER(TRIM(COALESCE(l.destination, '')))
                               OR LOWER(TRIM(t2.name)) = LOWER(TRIM(COALESCE(l.destination, '')))
                            ORDER BY t2.is_active DESC, t2.created_at ASC
                            LIMIT 1)
                      ) = ?
                  """;

        String sql = """
                WITH lead_bookings AS (
                    SELECT b.lead_id,
                           MAX(b.booking_ref) FILTER (WHERE b.status IN ('CONFIRMED', 'COMPLETED')) AS booking_ref,
                           COALESCE(SUM(GREATEST(0, b.total_amount - b.discount_amount))
                               FILTER (WHERE b.status IN ('CONFIRMED', 'COMPLETED')), 0) AS booked_revenue
                      FROM bookings b
                     WHERE b.lead_id IS NOT NULL
                     GROUP BY b.lead_id
                )
                SELECT l.id,
                       l.customer_name,
                       l.mobile_number,
                       l.whatsapp_number,
                       l.email,
                       l.source,
                       l.status,
                       l.heat,
                       COALESCE(t.name, l.destination) AS resolved_destination,
                       l.trip_id,
                       l.budget,
                       l.owner_id,
                       u.full_name AS owner_name,
                       l.consent_given,
                       l.call_count,
                       l.last_contacted_at,
                       l.follow_up_date,
                       l.follow_up_at,
                       l.utm_source,
                       l.utm_medium,
                       l.utm_campaign,
                       l.utm_content,
                       l.landing_page,
                       l.meta_campaign_id,
                       l.meta_ad_id,
                       l.meta_form_id,
                       lb.booking_ref,
                       COALESCE(lb.booked_revenue, 0) AS booked_revenue,
                       l.created_at
                  FROM leads l
                  LEFT JOIN users u ON u.id = l.owner_id
                  LEFT JOIN trips t ON t.id = l.trip_id
                  LEFT JOIN lead_bookings lb ON lb.lead_id = l.id
                 WHERE l.deleted_at IS NULL
                   AND (l.source IN ('WEBSITE', 'STOREFRONT')
                        OR (l.landing_page IS NOT NULL AND TRIM(l.landing_page) <> ''))
                   AND (CAST(? AS timestamptz) IS NULL OR l.created_at >= ?)
                   AND (CAST(? AS timestamptz) IS NULL OR l.created_at < ?)
                """ + tripCondition + """
                 ORDER BY l.created_at DESC
                 LIMIT ?
                """;

        List<Object> params = new ArrayList<>();
        params.add(tsFrom);
        params.add(tsFrom);
        params.add(tsTo);
        params.add(tsTo);
        if (!unmatchedOnly) {
            params.add(parsedTripId);
        }
        params.add(clamped);

        return jdbc.query(sql,
                (rs, rowNum) -> new CampaignLeadRow(
                        rs.getObject("id", UUID.class),
                        rs.getString("customer_name"),
                        rs.getString("mobile_number"),
                        rs.getString("whatsapp_number"),
                        rs.getString("email"),
                        rs.getString("source"),
                        rs.getString("status"),
                        rs.getString("heat"),
                        rs.getString("resolved_destination"),
                        rs.getObject("trip_id", UUID.class),
                        rs.getBigDecimal("budget"),
                        rs.getObject("owner_id", UUID.class),
                        rs.getString("owner_name"),
                        rs.getBoolean("consent_given"),
                        rs.getInt("call_count"),
                        toInstant(rs.getTimestamp("last_contacted_at")),
                        rs.getObject("follow_up_date", LocalDate.class),
                        toInstant(rs.getTimestamp("follow_up_at")),
                        rs.getString("utm_source"),
                        rs.getString("utm_medium"),
                        rs.getString("utm_campaign"),
                        rs.getString("utm_content"),
                        rs.getString("landing_page"),
                        rs.getString("meta_campaign_id"),
                        rs.getString("meta_ad_id"),
                        rs.getString("meta_form_id"),
                        rs.getString("booking_ref"),
                        rs.getBigDecimal("booked_revenue"),
                        toInstant(rs.getTimestamp("created_at"))),
                params.toArray());
    }

    @Transactional(readOnly = true)
    public CaptureSummaryResponse getCaptureSummary(int days) {
        int clampedDays = Math.min(Math.max(days, 1), 90);
        Instant since = Instant.now().minus(clampedDays, ChronoUnit.DAYS);
        Timestamp tsSince = Timestamp.from(since);

        String webhookSql = """
                SELECT UPPER(source) AS source,
                       COUNT(*) AS total,
                       COUNT(*) FILTER (WHERE status = 'success') AS success_cnt,
                       COUNT(*) FILTER (WHERE status = 'duplicate') AS duplicate_cnt,
                       COUNT(*) FILTER (WHERE status = 'failed') AS failed_cnt,
                       MAX(created_at) AS last_at
                  FROM webhook_logs
                 WHERE created_at >= ?
                 GROUP BY UPPER(source)
                 ORDER BY total DESC
                """;
        List<CaptureSourceStats> webhookStats = jdbc.query(webhookSql,
                (rs, rowNum) -> new CaptureSourceStats(
                        rs.getString("source"),
                        rs.getLong("total"),
                        rs.getLong("success_cnt"),
                        rs.getLong("duplicate_cnt"),
                        rs.getLong("failed_cnt"),
                        toInstant(rs.getTimestamp("last_at"))),
                tsSince);

        String reasonsSql = """
                SELECT COALESCE(NULLIF(TRIM(error_message), ''), 'Unknown rejection') AS reason,
                       COUNT(*) AS cnt
                  FROM webhook_logs
                 WHERE created_at >= ? AND status = 'failed'
                 GROUP BY reason
                 ORDER BY cnt DESC
                 LIMIT 8
                """;
        List<RejectionReasonRow> topRejections = jdbc.query(reasonsSql,
                (rs, rowNum) -> new RejectionReasonRow(
                        WebhookSanitizer.safeError(rs.getString("reason")),
                        rs.getLong("cnt")),
                tsSince);

        String metaSql = """
                SELECT COUNT(*) AS total,
                       COUNT(*) FILTER (WHERE status = 'PROCESSED') AS processed_cnt,
                       COUNT(*) FILTER (WHERE status = 'DUPLICATE') AS duplicate_cnt,
                       COUNT(*) FILTER (WHERE status = 'FAILED') AS failed_cnt,
                       MAX(created_at) AS last_at
                  FROM meta_leadgen_events
                 WHERE created_at >= ?
                """;
        MetaLeadgenStats metaStats = jdbc.queryForObject(metaSql,
                (rs, rowNum) -> new MetaLeadgenStats(
                        rs.getLong("total"),
                        rs.getLong("processed_cnt"),
                        rs.getLong("duplicate_cnt"),
                        rs.getLong("failed_cnt"),
                        toInstant(rs.getTimestamp("last_at"))),
                tsSince);

        String leadsBySourceSql = """
                SELECT source, COUNT(*) AS cnt
                  FROM leads
                 WHERE deleted_at IS NULL AND created_at >= ?
                 GROUP BY source
                 ORDER BY cnt DESC
                """;
        Map<String, Long> leadsBySource = new LinkedHashMap<>();
        jdbc.query(leadsBySourceSql, rs -> {
            leadsBySource.put(rs.getString("source"), rs.getLong("cnt"));
        }, tsSince);

        return new CaptureSummaryResponse(clampedDays, webhookStats, topRejections, metaStats, leadsBySource);
    }

    @Transactional(readOnly = true)
    public MetaLeadgenReportResponse getMetaLeadgenReport(String status, int days, int limit) {
        int clampedDays = Math.min(Math.max(days, 1), 180);
        int clampedLimit = Math.min(Math.max(limit, 1), 200);
        Instant since = Instant.now().minus(clampedDays, ChronoUnit.DAYS);
        Timestamp tsSince = Timestamp.from(since);
        String st = blankToNull(status);
        if (st != null) st = st.toUpperCase(Locale.ROOT);

        String summarySql = """
                SELECT COUNT(*) AS total,
                       COUNT(*) FILTER (WHERE status = 'PROCESSED') AS processed_cnt,
                       COUNT(*) FILTER (WHERE status = 'DUPLICATE') AS duplicate_cnt,
                       COUNT(*) FILTER (WHERE status = 'FAILED') AS failed_cnt,
                       MAX(created_at) AS last_at
                  FROM meta_leadgen_events
                 WHERE created_at >= ?
                """;
        MetaLeadgenStats stats = jdbc.queryForObject(summarySql,
                (rs, rowNum) -> new MetaLeadgenStats(
                        rs.getLong("total"),
                        rs.getLong("processed_cnt"),
                        rs.getLong("duplicate_cnt"),
                        rs.getLong("failed_cnt"),
                        toInstant(rs.getTimestamp("last_at"))),
                tsSince);

        String formsSql = """
                SELECT COALESCE(NULLIF(TRIM(m.form_id), ''), 'Direct / Unknown form') AS form_id,
                       MAX(NULLIF(TRIM(m.page_id), '')) AS page_id,
                       MAX(NULLIF(TRIM(m.campaign_id), '')) AS campaign_id,
                       COUNT(*) AS events_cnt,
                       COUNT(*) FILTER (WHERE m.status = 'PROCESSED') AS processed_cnt,
                       COUNT(*) FILTER (WHERE m.status = 'DUPLICATE') AS duplicate_cnt,
                       COUNT(*) FILTER (WHERE m.status = 'FAILED') AS failed_cnt,
                       COUNT(DISTINCT l.id) FILTER (
                           WHERE l.status = 'BOOKING_CONFIRMED'
                              OR EXISTS (
                                  SELECT 1 FROM bookings b
                                   WHERE b.lead_id = l.id
                                     AND b.status IN ('CONFIRMED', 'COMPLETED')
                              )
                       ) AS booked_cnt,
                       MAX(m.created_at) AS last_event_at
                  FROM meta_leadgen_events m
                  LEFT JOIN leads l ON l.id = m.lead_id AND l.deleted_at IS NULL
                 WHERE m.created_at >= ?
                 GROUP BY form_id
                 ORDER BY events_cnt DESC, last_event_at DESC
                 LIMIT 50
                """;
        List<MetaFormRow> forms = jdbc.query(formsSql,
                (rs, rowNum) -> new MetaFormRow(
                        rs.getString("form_id"),
                        rs.getString("page_id"),
                        rs.getString("campaign_id"),
                        rs.getLong("events_cnt"),
                        rs.getLong("processed_cnt"),
                        rs.getLong("duplicate_cnt"),
                        rs.getLong("failed_cnt"),
                        rs.getLong("booked_cnt"),
                        toInstant(rs.getTimestamp("last_event_at"))),
                tsSince);

        String eventsSql = """
                SELECT m.id,
                       m.meta_lead_id,
                       m.page_id,
                       m.form_id,
                       m.ad_id,
                       m.campaign_id,
                       m.lead_id,
                       l.customer_name AS lead_name,
                       l.source AS lead_source,
                       l.status AS lead_status,
                       u.full_name AS owner_name,
                       m.status,
                       m.error_message,
                       m.created_at,
                       m.processed_at
                  FROM meta_leadgen_events m
                  LEFT JOIN leads l ON l.id = m.lead_id
                  LEFT JOIN users u ON u.id = l.owner_id
                 WHERE m.created_at >= ?
                   AND (CAST(? AS varchar) IS NULL OR m.status = ?)
                 ORDER BY m.created_at DESC
                 LIMIT ?
                """;
        List<MetaLeadgenEventRow> events = jdbc.query(eventsSql,
                (rs, rowNum) -> new MetaLeadgenEventRow(
                        rs.getObject("id", UUID.class),
                        rs.getString("meta_lead_id"),
                        rs.getString("page_id"),
                        rs.getString("form_id"),
                        rs.getString("ad_id"),
                        rs.getString("campaign_id"),
                        rs.getObject("lead_id", UUID.class),
                        rs.getString("lead_name"),
                        rs.getString("lead_source"),
                        rs.getString("lead_status"),
                        rs.getString("owner_name"),
                        rs.getString("status"),
                        WebhookSanitizer.safeError(rs.getString("error_message")),
                        toInstant(rs.getTimestamp("created_at")),
                        toInstant(rs.getTimestamp("processed_at"))),
                tsSince, st, st, clampedLimit);

        return new MetaLeadgenReportResponse(clampedDays, stats, forms, events);
    }

    private static double rate(long num, long denom) {
        if (denom <= 0) return 0.0;
        return BigDecimal.valueOf((num * 100.0) / denom)
                .setScale(1, RoundingMode.HALF_UP)
                .doubleValue();
    }

    private static Instant toInstant(Timestamp ts) {
        return ts == null ? null : ts.toInstant();
    }

    private static String blankToNull(String v) {
        return v == null || v.isBlank() ? null : v.trim();
    }

    private static final class WebhookSanitizer {
        static String safeError(String msg) {
            if (msg == null || msg.isBlank()) return null;
            String cleaned = msg.replaceAll("(?i)access_token=[^&\\s]+", "access_token=***")
                    .replaceAll("(?i)EAA[A-Za-z0-9]+", "***")
                    .replaceAll("\\b[6-9]\\d{9}\\b", "***");
            return cleaned.length() > 240 ? cleaned.substring(0, 240) : cleaned;
        }
    }

    // --- DTOs ---

    public record ToplineFunnel(
            long leads, long open, long contacted, long quoted, long booked, long lost,
            double conversionRate, double contactedRate,
            BigDecimal pipelineValue, BigDecimal bookedRevenue, BigDecimal collectedRevenue,
            Double avgResponseMinutes
    ) {}

    public record ChannelFunnelRow(
            String source, long leads, long open, long contacted, long interested,
            long quoted, long booked, long lost,
            double conversionRate, double contactedRate,
            BigDecimal pipelineValue, BigDecimal bookedRevenue, BigDecimal collectedRevenue,
            Double avgResponseMinutes
    ) {}

    public record CampaignAttributionRow(
            String campaignKey, String source, String utmSource, String utmMedium,
            String metaCampaignId, String metaFormId,
            long leads, long open, long quoted, long booked, long lost,
            double conversionRate, BigDecimal pipelineValue, BigDecimal bookedRevenue,
            Instant lastLeadAt
    ) {}

    public record DailyTrendRow(LocalDate day, long leads, long booked) {}

    public record MarketingOverviewResponse(
            String range, Instant from, Instant to,
            ToplineFunnel topline,
            List<ChannelFunnelRow> channels,
            List<CampaignAttributionRow> campaigns,
            List<DailyTrendRow> daily
    ) {}

    public record CampaignLeadRow(
            UUID id, String customerName, String mobileNumber, String whatsappNumber, String email,
            String source, String status, String heat, String destination, UUID tripId,
            BigDecimal budget, UUID ownerId, String ownerName, boolean consentGiven,
            int callCount, Instant lastContactedAt, LocalDate followUpDate, Instant followUpAt,
            String utmSource, String utmMedium, String utmCampaign, String utmContent, String landingPage,
            String metaCampaignId, String metaAdId, String metaFormId,
            String bookingRef, BigDecimal bookedRevenue, Instant createdAt
    ) {}

    public record CampaignLeadsPage(
            List<CampaignLeadRow> content, long totalElements, int totalPages, int page, int size
    ) {}

    public record LandingPageRow(
            UUID tripId, String name, String slug, String category, boolean active,
            BigDecimal baseCost, int durationDays,
            boolean hasCoverImage, boolean hasMetaTitle, boolean hasMetaDescription, boolean hasContentBrief,
            long upcomingBatches, long reviewCount, long faqCount, int readinessScore,
            long enquiries, long open, long contacted, long quoted, long booked, long lost,
            double conversionRate, BigDecimal pipelineValue, BigDecimal bookedRevenue, Instant lastEnquiryAt
    ) {}

    private record UnmatchedBucket(long enquiries, long open, long quoted, long booked, BigDecimal bookedRevenue) {}

    public record LandingPagesSummary(
            long totalPages, long livePages, long seoReadyPages, long highReadinessPages,
            long totalEnquiries, long openEnquiries, long quotedEnquiries, long bookedEnquiries,
            double conversionRate, BigDecimal bookedRevenue, long unmatchedEnquiries
    ) {}

    public record LandingPagesReportResponse(
            String range, LandingPagesSummary summary, List<LandingPageRow> pages
    ) {}

    public record CaptureSourceStats(
            String source, long total, long success, long duplicate, long failed, Instant lastAttemptAt
    ) {}

    public record RejectionReasonRow(String reason, long count) {}

    public record MetaLeadgenStats(
            long total, long processed, long duplicate, long failed, Instant lastEventAt
    ) {}

    public record CaptureSummaryResponse(
            int days,
            List<CaptureSourceStats> webhookSources,
            List<RejectionReasonRow> topRejections,
            MetaLeadgenStats metaLeadgen,
            Map<String, Long> leadsBySource
    ) {}

    public record MetaFormRow(
            String formId, String pageId, String campaignId,
            long events, long processed, long duplicate, long failed, long booked, Instant lastEventAt
    ) {}

    public record MetaLeadgenEventRow(
            UUID id, String metaLeadId, String pageId, String formId, String adId, String campaignId,
            UUID leadId, String leadName, String leadSource, String leadStatus, String ownerName,
            String status, String errorMessage, Instant createdAt, Instant processedAt
    ) {}

    public record MetaLeadgenReportResponse(
            int days,
            MetaLeadgenStats stats,
            List<MetaFormRow> forms,
            List<MetaLeadgenEventRow> events
    ) {}
}
