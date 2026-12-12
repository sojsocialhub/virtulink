import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminAuth, getAdminDb } from '@/lib/firebase-admin';
import { cancelSmsRental } from '@/lib/no1verify-sms';

export const dynamic = 'force-dynamic';

const fail = (message: string, status = 400) =>
  NextResponse.json({ status: false, message }, { status });

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params; // activationId
    const header = request.headers.get('authorization') || '';
    if (!header.startsWith('Bearer ')) return fail('Authentication required.', 401);
    
    const decoded = await getAdminAuth().verifyIdToken(header.substring(7));
    const userId = decoded.uid;
    const db = getAdminDb();

    const snap = await db.collection('no1verify_sms_rentals')
      .where('activationId', '==', id)
      .where('userId', '==', userId)
      .limit(1)
      .get();

    if (snap.empty) return fail('Order not found in database.', 404);
    
    const orderRef = snap.docs[0].ref;
    const order = snap.docs[0].data();

    if (order.refunded) return fail('Already cancelled or refunded', 400);
    if (!order.supplierId) return fail('Supplier ID missing', 400);

    // 1. Tell No1Verify to cancel and refund
    try {
      await cancelSmsRental(order.supplierId);
    } catch (e: any) {
      return fail('No1Verify failed to cancel: ' + e.message, 502);
    }

    // 2. Refund the user on our end
    const userRef = db.collection('users').doc(userId);
    let refundedPrice = 0;

    await db.runTransaction(async (tx) => {
      const u = await tx.get(userRef);
      refundedPrice = Number(order.price || 0);
      const currentBalance = Number(u.data()?.walletBalance || 0);

      tx.update(userRef, { walletBalance: currentBalance + refundedPrice });
      tx.update(orderRef, { status: 'cancelled', refunded: true, refundedAt: FieldValue.serverTimestamp() });

      const txRef = db.collection('transactions').doc();
      tx.set(txRef, {
        userId,
        userEmail: decoded.email || '',
        type: 'refund',
        service: `Cancelled ${order.serviceName}`,
        amount: refundedPrice,
        status: 'Completed',
        date: new Date().toISOString(),
        reference: `refund_${order.reference}`,
        createdAt: FieldValue.serverTimestamp(),
      });
    });

    return NextResponse.json({ status: true, message: 'Cancelled and refunded.' });
  } catch (error: any) {
    console.error('Cancel error:', error);
    return fail(error.message || 'Unable to cancel rental.', 500);
  }
}
