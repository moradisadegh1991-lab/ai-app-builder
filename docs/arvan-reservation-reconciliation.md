# تطبیق و تسویهٔ قابل ممیزی رزروهای `held` درگاه آروان

این سند روش استاندارد و قابل ممیزی برای بررسی و تسویهٔ رزروهای مالیِ باقی‌مانده در وضعیت `held` (مثلاً پس از خطاهای `424` یا `502`/`503`/`504`) را مشخص می‌کند.

> **قانون قطعی:** هیچ رزرو `held` هرگز نباید صرفاً به‌دلیل نبود ردیف متناظر در `usage_records` آزاد (`released`) شود. هر تغییر وضعیت باید پس از تطبیق با گزارش/صورتحساب درگاه آروان انجام و مستند شود.

## ۱. استخراج فهرست رزروهای `held` (فقط خواندنی)

```sql
SELECT
  r.id AS reservation_id,
  r.created_at AT TIME ZONE 'UTC' AS created_utc,
  r.run_id,
  r.project_id,
  r.tokens,
  r.reserved_toman,
  r.state,
  r.used_platform_key,
  r.quota_exempt,
  u.id AS usage_record_id
FROM usage_reservations r
LEFT JOIN usage_records u ON u.reservation_id = r.id
WHERE r.run_id = '<RUN_ID>'::uuid
ORDER BY r.created_at ASC;
```

## ۲. تطبیق با لاگ Worker و گزارش آروان (فقط خواندنی)

1. روی VPS، لاگ‌های هر دو Worker را در بازهٔ زمانی تلاش‌ها بررسی کنید (بدون چاپ کلید یا متن prompt):
   ```bash
   journalctl -u moradi-ideaapp-spec-worker.service -u moradi-ideaapp-code-worker.service \
     --since "2026-12-03 15:00:00 UTC" --until "2026-12-03 15:35:00 UTC" --no-pager \
     | grep -E "Workflow execution stopped|retained reservation|424|502|503|504|request"
   ```
2. در پنل/گزارش مصرف آروان برای همان بازهٔ UTC (مثلاً `15:06`، `15:13` و `15:25 UTC`) هر درخواست را با جدول زیر تطبیق دهید:
   - `reservation_id`
   - `created_utc`
   - `model` (`Gemini-2.5-Pro` یا `Kimi-K2.6`)
   - کد HTTP واقعی در گزارش آروان (`424` / `502` / `200` / ...)
   - `request_id` (`x-request-id` یا شناسهٔ گزارش آروان)
   - توکن ورودی/خروجی و هزینهٔ واقعیِ صورتحساب‌شده در آروان (تومان)

## ۳. تصمیم تسویه برای هر رزرو (بر اساس شواهد صورتحساب)

### حالت الف: گزارش قطعی آروان تأیید می‌کند هزینه = ۰ تومان بوده است
فقط پس از ثبت مدرک تطبیق (شناسهٔ گزارش/فاکتور آروان، بازهٔ زمانی، `request_id` یا تأیید نبود مصرف در همان بازه)، رزرو را در تراکنش تک‌ردیفی آزاد کنید:

```sql
BEGIN;
UPDATE usage_reservations
SET state = 'released'
WHERE id = '<RESERVATION_ID>'::uuid
  AND state = 'held'
  AND NOT EXISTS (
    SELECT 1 FROM usage_records WHERE reservation_id = '<RESERVATION_ID>'::uuid
  )
RETURNING id, state, reserved_toman;
COMMIT;
```

### حالت ب: گزارش آروان تأیید می‌کند هزینه > ۰ تومان بوده است
هرگز رزرو را آزاد نکنید. با قفل تراکنشی `pg_advisory_xact_lock(19871205)` وضعیت رزرو را به `settled` تغییر دهید و ردیف متناظر را در `usage_records` با ارجاع صورتحساب ثبت کنید:

```sql
BEGIN;
WITH guard AS (SELECT pg_advisory_xact_lock(19871205)),
settled AS (
  UPDATE usage_reservations
  SET state = 'settled',
      tokens = <ACTUAL_TOTAL_TOKENS>,
      reserved_toman = <ACTUAL_COST_TOMAN>
  FROM guard
  WHERE id = '<RESERVATION_ID>'::uuid
    AND state = 'held'
  RETURNING id, user_id, project_id, run_id, used_platform_key
)
INSERT INTO usage_records (
  user_id, project_id, provider, model, purpose,
  input_tokens, output_tokens, used_platform_key,
  reservation_id, run_id, agent_role, gateway,
  estimated_cost_toman, tariff_snapshot
)
SELECT
  user_id, project_id, 'arvan', '<ACTUAL_MODEL>', '<PURPOSE>',
  <ACTUAL_INPUT_TOKENS>, <ACTUAL_OUTPUT_TOKENS>, used_platform_key,
  id, run_id, '<AGENT_ROLE>', '<GATEWAY_HOST>',
  <ACTUAL_COST_TOMAN>,
  jsonb_build_object(
    'source', 'arvan-invoice-reconciliation',
    'invoiceRef', '<ARVAN_INVOICE_OR_REQUEST_ID>',
    'reconciledBy', '<OPERATOR>',
    'reconciledAt', to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
    'inputTomanPerMillion', <INPUT_RATE>,
    'outputTomanPerMillion', <OUTPUT_RATE>,
    'updatedAt', to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
  )
FROM settled
RETURNING id, reservation_id, estimated_cost_toman;
COMMIT;
```

### حالت ج: گزارش آروان هنوز قطعی یا در دسترس نیست
رزرو را در وضعیت `held` نگه دارید تا صورتحساب نهایی آروان تطبیق داده شود.
