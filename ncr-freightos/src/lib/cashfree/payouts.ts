import crypto from 'crypto';

export function isCashfreeConfigured(): boolean {
  return Boolean(
    process.env.CASHFREE_PAYOUT_CLIENT_ID &&
      process.env.CASHFREE_PAYOUT_CLIENT_SECRET
  );
}

export function getCashfreeBaseUrl(): string {
  return process.env.CASHFREE_ENV === 'PRODUCTION'
    ? 'https://api.cashfree.com'
    : 'https://sandbox.cashfree.com';
}

export interface CashfreeTransferInput {
  transferId: string;
  amount: number;
  beneficiaryId?: string | null;
  beneficiaryName: string;
  bankAccountNo: string;
  bankIfsc: string;
  phone: string;
  remarks: string;
}

export interface CashfreeTransferResult {
  ok: boolean;
  mode: 'LIVE_CASHFREE' | 'SANDBOX_SIMULATED';
  transferId: string;
  utr: string;
  status: 'SUCCESS' | 'PENDING' | 'FAILED';
  raw: Record<string, unknown>;
  error?: string;
}

export async function triggerCashfreeImpsTransfer(
  input: CashfreeTransferInput
): Promise<CashfreeTransferResult> {
  if (!isCashfreeConfigured()) {
    const simUtr = `SIMIMPS${Date.now().toString().slice(-8)}`;
    return {
      ok: true,
      mode: 'SANDBOX_SIMULATED',
      transferId: input.transferId,
      utr: simUtr,
      status: 'SUCCESS',
      raw: {
        simulated: true,
        transfer_id: input.transferId,
        transfer_amount: input.amount,
        utr: simUtr,
      },
    };
  }

  const baseUrl = getCashfreeBaseUrl();
  const payload = {
    transfer_id: input.transferId,
    transfer_amount: input.amount,
    transfer_mode: 'imps',
    beneficiary_details: input.beneficiaryId
      ? { beneficiary_id: input.beneficiaryId }
      : {
          beneficiary_name: input.beneficiaryName,
          beneficiary_instrument_details: {
            bank_account_number: input.bankAccountNo,
            bank_ifsc: input.bankIfsc,
          },
          beneficiary_contact_details: {
            beneficiary_phone: input.phone,
          },
        },
    remarks: input.remarks,
  };

  const res = await fetch(`${baseUrl}/payout/transfers`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-client-id': process.env.CASHFREE_PAYOUT_CLIENT_ID!,
      'x-client-secret': process.env.CASHFREE_PAYOUT_CLIENT_SECRET!,
      'x-api-version': '2024-01-01',
    },
    body: JSON.stringify(payload),
  });

  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    return {
      ok: false,
      mode: 'LIVE_CASHFREE',
      transferId: input.transferId,
      utr: '',
      status: 'FAILED',
      raw: data,
      error: String(data.message || `Cashfree HTTP ${res.status}`),
    };
  }

  return {
    ok: true,
    mode: 'LIVE_CASHFREE',
    transferId: input.transferId,
    utr: String(data.cf_transfer_id || data.utr || input.transferId),
    status: data.status === 'SUCCESS' ? 'SUCCESS' : 'PENDING',
    raw: data,
  };
}

export function verifyCashfreeWebhookSignature(
  rawBody: string,
  timestamp: string | null,
  signature: string | null
): boolean {
  const secret = process.env.CASHFREE_WEBHOOK_SECRET;
  if (!secret || !timestamp || !signature) return false;

  const signedPayload = `${timestamp}${rawBody}`;
  const expected = crypto
    .createHmac('sha256', secret)
    .update(signedPayload)
    .digest('base64');

  const sigBuf = Buffer.from(signature);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length) return false;
  return crypto.timingSafeEqual(sigBuf, expBuf);
}
