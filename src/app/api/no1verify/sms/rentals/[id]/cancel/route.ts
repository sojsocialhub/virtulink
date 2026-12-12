import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminAuth, getAdminDb } from '@/lib/firebase-admin';

export const dynamic = 'force-dynamic';

const fail = (message: string, status = 400) =>
  NextResponse.json({ status: false, message }, { status });

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params; // This is the activationId (phone number id)
    const header = request.headers.get('authorization') || '';
    if (!header.startsWith('Bearer ')) return fail('Authentication required.', 401);
    
    const decoded = await getAdminAuth().verifyIdToken(header.substring(7));
    const userId = decoded.uid;

    const db = getAdminDb();
    
    // Find the order by activationId, NOT by doc.id
    const snap = await db.collection('no1verify_sms_rentals')
      .where('activationId', '==', id)
      .where('userId', '==', userId)
      .limit(1)
      .get();

    if (snap.empty) return fail('Order not found in database.', 404);
    
    const orderRef = snap.docs[0].ref;
    const userRef = db.collection('users').doc(userId);
    let refundedPrice = 0;

    await db.runTransaction(async (tx) => {
      const o = await tx.get(orderRef);
      const u = await tx.get(userRef);

      if (o.data()?.status === 'cancelled' || o.data()?.refunded) {
        throw new Error('Already cancelled or refunded');
      }

      refundedPrice = Number(o.data()?.price || 0);
      const currentBalance = Number(u.data()?.walletBalance || 0);

      // 1. Refund the user
      tx.update(userRef, { walletBalance: currentBalance + refundedPrice });

      // 2. Mark order as cancelled & refunded
      tx.update(orderRef, {
        status: 'cancelled',
        refunded: true,
        refundedAt: FieldValue.serverTimestamp(),
      });

      // 3. Log the refund transaction
      const txRef = db.collection('transactions').doc();
      tx.set(txRef, {
        userId,
        userEmail: decoded.email || '',
        type: 'refund',
        service: `Cancelled ${o.data()?.serviceName}`,
        amount: refundedPrice,
        status: 'Completed',
        date: new Date().toISOString(),
        reference: `refund_${o.data()?.reference}`,
        createdAt: FieldValue.serverTimestamp(),
      });
    });

    return NextResponse.json({ status: true, message: 'Cancelled and refunded.' });
  } catch (error: any) {
    console.error('Cancel error:', error);
    return fail(error.message || 'Unable to cancel rental.', 500);
  }
}
