import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { getSingleSmsRental } from '@/lib/no1verify-sms';
import { No1VerifyError } from '@/lib/no1verify';

export const dynamic = 'force-dynamic';

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params; // This is the activationId (e.g. 1270350016)
    if (!id) return NextResponse.json({ status: false, message: 'Invalid id.' }, { status: 400 });

    const db = getAdminDb();
    // Look up the order in Firestore to get the supplierId (e.g. 536049)
    const snap = await db.collection('no1verify_sms_rentals')
      .where('activationId', '==', id)
      .limit(1)
      .get();

    if (snap.empty) return NextResponse.json({ status: false, message: 'Order not found.' }, { status: 404 });
    
    const orderDoc = snap.docs[0];
    const order = orderDoc.data();
    const supplierId = order.supplierId;

    if (!supplierId) return NextResponse.json({ status: false, message: 'Supplier ID missing.' }, { status: 400 });

    // Fetch LIVE data from No1Verify
    const supplier = await getSingleSmsRental(supplierId);
    if (!supplier) throw new Error('Empty supplier response');

    const smsCode = supplier.sms_code || '';
    const status = supplier.status || 'waiting_code';
    const expiresAt = supplier.expires_at || '';
    const isRefunded = supplier.refunded === true;

    // Update Firestore if status changed
    if (order.status !== status) {
      await orderDoc.ref.update({ status, lastPolledAt: new Date() });
    }

    return NextResponse.json({
      status: true,
      rental: {
        activationId: id,
        phoneNumber: order.phoneNumber || supplier.phone_number || '',
        serviceName: order.serviceName || '',
        rentalStatus: status,
        smsCode, // <-- The actual SMS text!
        expiresAt,
        refunded: isRefunded,
        supplierRaw: supplier,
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
