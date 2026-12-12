import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { findSmsRental } from '@/lib/no1verify-sms';
import { No1VerifyError } from '@/lib/no1verify';

export const dynamic = 'force-dynamic';

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    if (!id || !/^[A-Za-z0-9_-]{1,40}$/.test(id)) {
      return NextResponse.json({ status: false, message: 'Invalid rental id.' }, { status: 400 });
    }

    // Fetch from supplier
    let supplier: any = null;
    try {
      supplier = await findSmsRental(id);
    } catch (e) {
      if (!(e instanceof No1VerifyError)) throw e;
      // Non-fatal — return last known from Firestore below
    }

    // Fetch last known from Firestore (by activationId)
    const db = getAdminDb();
    const snap = await db
      .collection('no1verify_sms_rentals')
      .where('activationId', '==', id)
      .limit(1)
      .get();
    const local = snap.empty ? null : snap.docs[0].data();

    const smsMessages: string[] = Array.isArray(supplier?.sms)
      ? supplier.sms.map((s: any) => (typeof s === 'string' ? s : String(s?.text ?? s?.message ?? '')))
      : Array.isArray(supplier?.messages)
      ? supplier.messages.map((s: any) => (typeof s === 'string' ? s : String(s?.text ?? s?.message ?? '')))
      : [];

    const status = String(supplier?.status ?? local?.status ?? 'pending');

    // Persist any new SMS we found
    if (!snap.empty && smsMessages.length > 0) {
      await snap.docs[0].ref.update({ status, smsMessages, lastPolledAt: new Date() }).catch(() => {});
    } else if (!snap.empty && status !== local?.status) {
      await snap.docs[0].ref.update({ status, lastPolledAt: new Date() }).catch(() => {});
    }

    return NextResponse.json({
      status: true,
      rental: {
        activationId: id,
        phoneNumber: local?.phoneNumber ?? supplier?.phone_number ?? '',
        serviceName: local?.serviceName ?? '',
        rentalStatus: status,
        smsMessages,
        supplierRaw: supplier ?? null,
      },
    });
  } catch (error: any) {
    console.error('SMS rental status error:', error);
    return NextResponse.json(
      { status: false, message: 'Unable to fetch rental status.' },
      { status: 502 },
    );
  }
}
