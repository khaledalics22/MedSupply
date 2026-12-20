import { createClient } from 'npm:@supabase/supabase-js@2.49.8';

const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const cronSecret = Deno.env.get('PUSH_WORKER_CRON_SECRET') ?? '';

function delayForAttempt(attempt: number) {
  return Math.min(3600, 300 * 2 ** Math.min(Math.max(attempt - 1, 0), 4));
}

function pushContent(eventType: string, audienceRole: string, payload: Record<string, unknown>) {
  const changeType = typeof payload.change_type === 'string' ? payload.change_type : '';
  if (audienceRole === 'admin') {
    switch (eventType) {
      case 'pharmacist_pending': return { title: 'Pending pharmacist registration', body: 'A pharmacist account is waiting for approval.' };
      case 'order_pending': return { title: 'New pending order', body: 'A new pharmacist order is waiting for review.' };
      case 'offer_low_stock': return { title: 'Low stock offer', body: 'An offer entered the low-stock range.' };
      case 'offer_out_of_stock': return { title: 'Out-of-stock offer', body: 'An offer is now out of stock.' };
    }
  } else if (audienceRole === 'pharmacist') {
    switch (eventType) {
      case 'order_confirmed': return { title: 'Order confirmed', body: 'Your order has been confirmed.' };
      case 'order_rejected': return { title: 'Order rejected', body: 'Your order has been rejected.' };
      case 'order_completed': return { title: 'Order completed', body: 'Your order has been completed.' };
      case 'offer_invalidation': {
        if (changeType === 'deleted') return { title: 'Offer changed', body: 'A provider offer relevant to you was removed.' };
        if (changeType === 'ineligible') return { title: 'Offer unavailable', body: 'A provider offer is no longer eligible.' };
        return { title: 'Offer changed', body: 'A provider offer relevant to you was updated.' };
      }
    }
  }
  return { title: 'MedSupply notification', body: 'Open MedSupply to view your notification.' };
}

function authorizeCron(request: Request) {
  if (!cronSecret) return false;
  const authorization = request.headers.get('authorization') ?? '';
  const headerSecret = request.headers.get('x-push-worker-secret') ?? '';
  return authorization === `Bearer ${cronSecret}` || headerSecret === cronSecret;
}

function receiptExpired(deadline: unknown) {
  if (typeof deadline !== 'string') return true;
  const timestamp = Date.parse(deadline);
  return Number.isNaN(timestamp) || timestamp <= Date.now();
}

Deno.serve(async (request) => {
  if (request.method !== 'POST') return new Response('Method not allowed', { status: 405 });
  if (!supabaseUrl || !serviceRoleKey) return new Response('Server push configuration missing', { status: 500 });
  if (!authorizeCron(request)) return new Response('Unauthorized', { status: 401 });

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  let failedDatabaseOperations = 0;

  const reconcileReceipts = async () => {
    const receiptRows = await admin.rpc('list_push_receipts', { p_limit: 100 });
    if (receiptRows.error) throw new Error(`list_push_receipts failed: ${receiptRows.error.message}`);

    const expireOrTerminal = async (row: any) => {
      const completed = await admin.rpc('complete_push_outbox', {
        p_outbox_id: row.outbox_id,
        p_claim_generation: row.claim_generation,
        p_status: 'failed',
        p_provider_message_id: row.ticket_id,
        p_error: 'Expo push receipt deadline exceeded',
        p_retry_delay_seconds: 300,
        p_disable_device: false,
        p_permanent: true,
      });
      if (completed.error || completed.data !== true) failedDatabaseOperations++;
    };

    const deferIfActive = async (row: any) => {
      if (receiptExpired(row.receipt_deadline_at)) {
        await expireOrTerminal(row);
        return;
      }
      const deferred = await admin.rpc('defer_push_receipt', {
        p_outbox_id: row.outbox_id,
        p_claim_generation: row.claim_generation,
        p_delay_seconds: 30,
      });
      if (deferred.error || deferred.data !== true) failedDatabaseOperations++;
    };

    const ticketMap = new Map<string, any>();
    for (const row of receiptRows.data ?? []) {
      if (receiptExpired(row.receipt_deadline_at)) {
        await expireOrTerminal(row);
      } else {
        ticketMap.set(String(row.ticket_id), row);
      }
    }

    if (ticketMap.size === 0) return;

    let response: Response;
    try {
      response = await fetch('https://exp.host/--/api/v2/push/getReceipts', {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: [...ticketMap.keys()] }),
      });
    } catch {
      for (const [, row] of ticketMap.entries()) await deferIfActive(row);
      return;
    }

    if (!response.ok) {
      for (const [, row] of ticketMap.entries()) await deferIfActive(row);
      return;
    }

    let body: any;
    try {
      body = await response.json();
    } catch {
      for (const [, row] of ticketMap.entries()) await deferIfActive(row);
      return;
    }

    const receipts = body?.data ?? {};

    for (const [ticketId, row] of ticketMap.entries()) {
      if (receiptExpired(row.receipt_deadline_at)) {
        await expireOrTerminal(row);
        continue;
      }

      const receipt = receipts[ticketId];
      if (!receipt) {
        await deferIfActive(row);
        continue;
      }

      if (receipt.status === 'ok') {
        const completed = await admin.rpc('complete_push_outbox', {
          p_outbox_id: row.outbox_id,
          p_claim_generation: row.claim_generation,
          p_status: 'delivered',
          p_provider_message_id: ticketId,
          p_disable_device: false,
        });
        if (completed.error || completed.data !== true) failedDatabaseOperations++;
        continue;
      }

      const errorCode = String(receipt.details?.error ?? receipt.message ?? 'Expo receipt error');
      const invalidToken = errorCode === 'DeviceNotRegistered';
      const completed = await admin.rpc('complete_push_outbox', {
        p_outbox_id: row.outbox_id,
        p_claim_generation: row.claim_generation,
        p_status: 'failed',
        p_provider_message_id: ticketId,
        p_error: errorCode,
        p_retry_delay_seconds: 300,
        p_disable_device: invalidToken,
        p_permanent: true,
      });
      if (completed.error || completed.data !== true) failedDatabaseOperations++;
    }
  };

  try {
    await reconcileReceipts();
  } catch (error) {
    return new Response(error instanceof Error ? error.message : 'Receipt reconciliation failed', { status: 502 });
  }

  const claimed = await admin.rpc('claim_push_outbox', { p_limit: 25 });
  if (claimed.error) return new Response(`claim_push_outbox failed: ${claimed.error.message}`, { status: 500 });

  let delivered = 0;
  let failed = 0;

  for (const row of claimed.data ?? []) {
    const payload = row.payload && typeof row.payload === 'object' ? row.payload : {};
    const content = pushContent(String(row.event_type ?? ''), String(row.audience_role ?? ''), payload);

    let response: Response;
    try {
      response = await fetch('https://exp.host/--/api/v2/push/send', {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          to: row.push_token,
          title: content.title,
          body: content.body,
          data: payload,
          channelId: 'medsupply-default',
          sound: 'default',
        }),
      });
    } catch (error) {
      const completed = await admin.rpc('complete_push_outbox', {
        p_outbox_id: row.outbox_id,
        p_claim_generation: row.claim_generation,
        p_status: 'failed',
        p_error: error instanceof Error ? error.message : 'Network push failure',
        p_retry_delay_seconds: delayForAttempt(row.attempt_count),
        p_disable_device: false,
        p_permanent: false,
      });
      if (completed.error || completed.data !== true) failedDatabaseOperations++;
      else failed++;
      continue;
    }

    let ticketBody: any;
    try {
      ticketBody = await response.json();
    } catch (error) {
      const completed = await admin.rpc('complete_push_outbox', {
        p_outbox_id: row.outbox_id,
        p_claim_generation: row.claim_generation,
        p_status: 'failed',
        p_error: 'Invalid Expo ticket response',
        p_retry_delay_seconds: delayForAttempt(row.attempt_count),
        p_disable_device: false,
        p_permanent: false,
      });
      if (completed.error || completed.data !== true) failedDatabaseOperations++;
      else failed++;
      continue;
    }

    const ticket = Array.isArray(ticketBody.data) ? ticketBody.data[0] : ticketBody.data;

    if (!response.ok || ticket?.status === 'error') {
      const details = String(ticket?.details?.error ?? ticket?.message ?? 'Expo push ticket error');
      const invalidToken = details === 'DeviceNotRegistered';
      const permanentCredentialError = ['InvalidCredentials', 'InvalidProviderCredentials', 'InvalidProviderConfiguration'].includes(details);
      const completed = await admin.rpc('complete_push_outbox', {
        p_outbox_id: row.outbox_id,
        p_claim_generation: row.claim_generation,
        p_status: 'failed',
        p_provider_message_id: ticket?.id ?? null,
        p_error: details,
        p_retry_delay_seconds: permanentCredentialError ? 604800 : delayForAttempt(row.attempt_count),
        p_disable_device: invalidToken,
        p_permanent: permanentCredentialError,
      });
      if (completed.error || completed.data !== true) failedDatabaseOperations++;
      else failed++;
      continue;
    }

    if (!ticket?.id) {
      const completed = await admin.rpc('complete_push_outbox', {
        p_outbox_id: row.outbox_id,
        p_claim_generation: row.claim_generation,
        p_status: 'failed',
        p_error: 'Expo ticket did not contain an ID',
        p_retry_delay_seconds: delayForAttempt(row.attempt_count),
        p_disable_device: false,
        p_permanent: false,
      });
      if (completed.error || completed.data !== true) failedDatabaseOperations++;
      else failed++;
      continue;
    }

    const recorded = await admin.rpc('record_push_ticket', {
      p_outbox_id: row.outbox_id,
      p_claim_generation: row.claim_generation,
      p_ticket_id: ticket.id,
    });
    if (recorded.error || recorded.data !== true) {
      failedDatabaseOperations++;
      continue;
    }
    delivered++;
  }

  if (failedDatabaseOperations > 0) {
    return new Response(JSON.stringify({ acceptedForReceiptReconciliation: delivered, failed, databaseErrors: failedDatabaseOperations }), { status: 500, headers: { 'Content-Type': 'application/json' } });
  }

  return new Response(JSON.stringify({ acceptedForReceiptReconciliation: delivered, failed }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
});
