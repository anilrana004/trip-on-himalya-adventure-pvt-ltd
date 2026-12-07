-- Transactional GST invoice WhatsApp template for automated invoice delivery.
INSERT INTO whatsapp_templates
    (code, interakt_name, label, language_code, expected_params, category, approval_status, enabled)
VALUES
    ('INVOICE_TAX_BILL', 'securetravels_gst_invoice', 'GST Tax Invoice', 'en',
     4, 'TRANSACTIONAL', 'APPROVED', true)
ON CONFLICT (code) DO NOTHING;
