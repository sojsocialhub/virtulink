import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';
import { smmsocOrderStatus } from '@/lib/smmsoc';

export const dynamic = 'force-dynamic';

function normalizeStatus(raw: string): string {
  const s = String(raw || '').toLowerCase().trim();
  if (s === 'pending') return 'Pending';
  if (s === 'in progress' || s === 'in_progress' || s === 'inprogress') return 'In Progress';
  if (s === 'processing') return 'Processing';
  if (s === 'completed') return 'Completed';
  if (s === 'partial') return 'Partial';
  if (s === 'canceled' || s === 'cancelled') return 'Cancelled';
  return raw || 'Pending';
}

async function handleSync(request: Request) {
  try {
    const cronSecret = process.env.CRON_SECRET;
    if (cronSecret) {
      const auth = request.headers.get('authorization');
      const urlSecret = new URL(request.url).searchParams.get('secret');
      if (auth !== `Bearer ${cronSecret}` && urlSecret !== cronSecret) {
        return NextResponse.json({ status: false, message: 'Unauthorized' }, { status: 401 });
      }
    }

    const db = getAdminDb();
    const ordersSnap = await db.collection('boost_orders').limit(500).get();

    const openOrders = ordersSnap.docs.filter((docSnap) => {
      const data = docSnap.data();
      const statusLower = String(data.status || '').toLowerCase();
      if (!data.providerOrderId) return false;
      if (statusLower === 'completed') return false;
      if (
        (statusLower === 'cancelled' || statusLower === 'canceled' || statusLower === 'partial') &&
        data.refunded === true
      ) {
        return false;
      }
      return true;
    });

    let updatedCount = 0;
    let refundedCount = 0;
    let refundedTotal = 0;
    const details: any[] = [];

    for (const docSnap of openOrders.slice(0, 30)) {
      const order = docSnap.data();

      try {
        const providerRes: any = await smmsocOrderStatus(String(order.providerOrderId));
        const rawStatus = String(providerRes?.status || order.providerStatus || 'Pending').trim();
        const normStatus = normalizeStatus(rawStatus);
        const remains = providerRes?.remains !== undefined ? Number(providerRes.remains) : null;

        const orderAmount = Number(order.amount || 0);
        const orderQty = Number(order.quantity || 0);

        let refundAmount = 0;
        if (normStatus === 'Cancelled' && order.refunded !== true) {
          refundAmount = orderAmount;
        } else if (normStatus === 'Partial' && order.refunded !== true) {
          if (remains !== null && orderQty > 0 && remains > 0) {
            refundAmount = Math.round((remains / orderQty) * orderAmount);
          }
        }

        const txByPurchase = await db
          .collection('transactions')
          .where('purchaseId', '==', docSnap.id)
          .limit(5)
          .get();

        let txDocs = txByPurchase.docs;
        if (txDocs.length === 0 && order.reference) {
          const txByRef = await db
            .collection('transactions')
            .where('reference', '==', order.reference)
            .limit(5)
            .get();
          txDocs = txByRef.docs;
        }

        const orderRef = db.collection('boost_orders').doc(docSnap.id);
        const userRef = order.userId ? db.collection('users').doc(String(order.userId)) : null;

        await db.runTransaction(async (transaction) => {
          const latestOrderSnap = await transaction.get(orderRef);
          const latestOrder = latestOrderSnap.data() || {};

          const latestUserSnap = userRef ? await transaction.get(userRef) : null;
          const latestUser = latestUserSnap?.data() || {};

          let actualRefund = 0;

          if (refundAmount > 0 && latestOrder.refunded !== true && userRef && latestUserSnap?.exists) {
            actualRefund = refundAmount;
            const currentBalance = Number(latestUser.walletBalance || 0);
            transaction.update(userRef, {
              walletBalance: currentBalance + actualRefund
            });

            const refundTxRef = db.collection('transactions').doc();
            transaction.set(refundTxRef, {
              userId: order.userId,
              userEmail: order.userEmail || '',
              type: 'refund',
              service: order.service || 'BOOST',
              productName: `BOOST Refund (${order.platform || ''} ${order.service || ''})`,
              productId: order.serviceId || '',
              providerOrderId: order.providerOrderId || '',
              amount: actualRefund,
              paymentMethod: 'Wallet',
              reference: `REFUND-${order.reference || docSnap.id}`,
              status: 'Completed',
              note: `Automatic refund for ${normStatus} BOOST order.`,
              date: FieldValue.serverTimestamp(),
              createdAt: FieldValue.serverTimestamp(),
              purchaseId: docSnap.id
            });
          }

          transaction.update(orderRef, {
            status: normStatus,
            providerStatus: rawStatus,
            ...(actualRefund > 0 ? { refunded: true, refundAmount: actualRefund } : {}),
            updatedAt: FieldValue.serverTimestamp()
          });

          for (const txDoc of txDocs) {
            transaction.update(db.collection('transactions').doc(txDoc.id), {
              status: normStatus,
              providerStatus: rawStatus,
              ...(actualRefund > 0 ? { refunded: true, refundAmount: actualRefund } : {}),
              updatedAt: FieldValue.serverTimestamp()
            });
          }

          if (actualRefund > 0) {
            refundedCount += 1;
            refundedTotal += actualRefund;
          }
          updatedCount += 1;
        });

        details.push({
          orderId: docSnap.id,
          providerOrderId: order.providerOrderId,
          status: normStatus,
          refundAmount
        });
      } catch (err: any) {
        console.error(`Sync failed for order ${docSnap.id}:`, err?.message || err);
      }
    }

    return NextResponse.json({
      status: true,
      checked: openOrders.length,
      updated: updatedCount,
      refundedCount,
      refundedTotal,
      details
    });
  } catch (error: any) {
    console.error('BOOST sync error:', error);
    return NextResponse.json(
      { status: false, message: error?.message || 'BOOST sync failed.' },
      { status: 500 }
    );
  }
}

export async function GET(request: Request) {
  return handleSync(request);
}

export async function POST(request: Request) {
  return handleSync(request);
}
