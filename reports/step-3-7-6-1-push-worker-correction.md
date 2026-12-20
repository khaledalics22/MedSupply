# Step 3.7.6.1 — Push Worker Correction Report

## Exact SQL changes

- Removed `session_user` authorization checks from worker RPCs.
- Added JWT role validation using `request.jwt.claim.role = 'service_role'` in all worker-only RPCs.
- Granted worker RPCs only to `service_role`; revoked `PUBLIC`, `anon`, and `authenticated`.
- Claim output now returns `admin_notification_events.event_type`, `audience_role`, and payload.
- Added `claim_generation bigint` to the push outbox and a nonnegative constraint.
- Added a receipt index.
- Added `record_push_ticket`, `defer_push_receipt`, and `list_push_receipts` RPCs.
- Completion and ticket recording require the exact claim generation and `status = sending`.
- Maximum attempts are enforced at claim and completion.

## Worker lifecycle

1. Validate `PUSH_WORKER_CRON_SECRET` and the scheduled bearer/header secret.
2. Reconcile existing ticket receipts.
3. Missing receipts are deferred rather than marked delivered or failed.
4. Receipt `ok` marks delivered.
5. `DeviceNotRegistered` disables only that device and fails the row.
6. Project credential errors are permanent failures and do not disable individual devices.
7. Ticket acceptance is recorded as `sending`; ticket acceptance is not confirmed delivery.
8. Network/ticket/transient receipt failures use backoff and retry until attempt 20.
9. Stale workers cannot complete or record tickets after another worker increments the claim generation.

## Message content

The worker maps event type and audience role to meaningful English title/body values. Raw event keys are not shown to users.

## Edge configuration

- `verify_jwt = false` is retained because the worker uses an application bearer secret.
- Required secrets:
  - `SUPABASE_URL`
  - `SUPABASE_SERVICE_ROLE_KEY`
  - `PUSH_WORKER_CRON_SECRET`
- Scheduled invocation must send `Authorization: Bearer <secret>` or `x-push-worker-secret: <secret>`.

## Validation

- `./node_modules/.bin/tsc --noEmit` passed.
- Deno is not installed, so no Deno CLI syntax check was performed.
- No remote service, migration, deployment, Expo, Docker, or database operation occurred.
- `database_schema.json` and `i18n.ts` were not modified.

## Step 3.7.6.2 — bounded receipt reconciliation

- A 24-hour receipt deadline is set when an Expo ticket is recorded.
- Missing receipts are deferred; polling does not increment send attempts.
- Deadline expiry transitions the row to failed with a clear error and retry/backoff behavior.
- Attempt 20 or permanent failure prevents further retries.
- Reclaimed failed rows clear old ticket/deadline values.
- Claim-generation protection and NULL status rejection remain enforced.

## Step 3.7.6.2 final corrections

- Receipt reconciliation checks `receipt_deadline_at` before requesting or deferring any receipt.
- If the 24-hour deadline expires, `complete_push_outbox` is called with the exact outbox ID and claim generation, `p_status = 'failed'`, timeout error text, and `p_permanent = true`.
- Expired tickets are never deferred again.
- Network/HTTP/JSON receipt polling failures defer only while the ticket deadline remains active.
- Missing/unreported receipts are not resubmitted and remain bounded by the 24-hour deadline.
- Receipt errors are terminal, preventing duplicate sends of an accepted ticket.
- Every worker RPC result is checked for both RPC errors and failed boolean return values.
