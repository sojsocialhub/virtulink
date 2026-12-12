import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminAuth, getAdminDb } from '@/lib/firebase-admin';
import { smsServicesRaw, rentSmsNumber, parseActivation, isDuplicate } from '@/lib/no1verify-sms';
import { normalizeSettings, sellingPriceNaira } from '@/lib/no1verify-pricing';
import { No1VerifyError } from '@/lib/no1verify';

export const dynamic = 'force-dynamic';

const fail = (message: string, status = 400) =>
  NextResponse.json({ status: false, message }, { status });

class UserFacing extends Error {}

export async function POST(request: Request) {
  try {
    const header = request.headers.get('authorization') || '';
    if (!header.startsWith('Bearer ')) return fail('Authentication required.', 401);
    const decoded = await getAdminAuth().verifyIdToken(header.substring(7));
    const userId = decoded.uid;

    const body = await request.json();
    const countryId = String(body?.countryId || '');
    const serviceId = String(body?.serviceId || '');
    const reference = String(body?.reference || '');

    if (!/^\d{1,4}$/.test(countryId)) return fail('Invalid country.');
    if (!/^[A-Za-z0-9_\-]{1,32}$/.test(serviceId)) return fail('Invalid service.');
    if (!/^[A-Za-z0-9_-]{8,40}$/.test(reference)) return fail('Invalid reference.');

    const db = getAdminDb();

    // Re-fetch supplier price at purchase time (never trust the client).
    const services = await smsServicesRaw(countryId);
    const svc = services.find((s) => s.id === serviceId);
    if (!svc) return fail('This service is no longer available for the selected country.');

    const settingsSnap = await db.collection('no1verify_settings').doc('pricing').get();
    const settings = normalizeSettings(settingsSnap.exists ? settingsSnap.data() : {});

    const costKobo = Math.round(svc.price * 100);
    const price = sellingPriceNaira(`${countryId}:${serviceId}`, costKobo, settings);
    if (price <= 0) return fail('This service is not for sale.');

    const orderRef = db.collection('no1verify_sms_rentals').doc(reference);
    const userRef = db.collection('users').doc(userId);

    await db.runTransaction(async (tx) => {
      const [userSnap, orderSnap] = await Promise.all([tx.get(userRef), tx.get(orderRef)]);
      if (orderSnap.exists) throw new UserFacing('This rental was already submitted.');
      if (!userSnap.exists) throw new UserFacing('Customer account was not found.');
      const balance = Number(userSnap.data()?.walletBalance || 0);
      if (balance < price) throw new UserFacing('Insufficient wallet balance. Please fund your wallet.');
      tx.update(userRef, { walletBalance: balance - price });
      tx.set(orderRef, {
        userId,
        userEmail: decoded.email || '',
        countryId,
        serviceId,
        serviceName: svc.name,
        price,
        costKobo,
        status: 'processing',
        reference,
        createdAt: FieldValue.serverTimestamp(),
      });
    });

    try {
      const result = await rentSmsNumber({
        service: serviceId,
        country: countryId,
        idempotencyKey: reference,
      });
      const act = parseActivation(result);
      if (!act || !act.activationId) {
        throw new No1VerifyError('Activation id missing from supplier response.', 'ambiguous');
      }

      await orderRef.update({
        status: 'active',
        activationId: act.activationId,
        supplierActivationId: act.id,
        phoneNumber: act.phoneNumber,
        supplierChargeNaira: act.price,
        duplicate: isDuplicate(result),
        supplierRaw: result?.data?.activation ?? null,
        deliveredAt: FieldValue.serverTimestamp(),
      });

      // Also log to the main transactions collection so it shows in history
      await db.collection('transactions').add({
        userId,
        userEmail: decoded.email || '',
        type: 'virtual_number',
        service: svc.name,
        amount: price,
        status: 'Completed',
        date: new Date().toISOString(),
        reference,
        createdAt: FieldValue.serverTimestamp(),
      });

      return NextResponse.json({
        status: true,
        orderId: reference,
        activationId: act.activationId,
        phoneNumber: act.phoneNumber,
        serviceName: svc.name,
        price,
      });
    } catch (error: any) {
      if (error instanceof No1VerifyError && error.kind === 'confirmed') {
        await db.runTransaction(async (tx) => {
          const [u, o] = await Promise.all([tx.get(userRef), tx.get(orderRef)]);
          if (!o.exists || o.data()?.status !== 'processing') return;
          tx.update(userRef, { walletBalance: Number(u.data()?.walletBalance || 0) + price });
          tx.update(orderRef, {
            status: 'failed',
            refunded: true,
            failureReason: String(error.message).slice(0, 200),
            failureCode: error.code || '',
          });
        });
        return fail('Your rental could not be completed and your wallet was refunded.', 502);
      }
      await orderRef.update({
        status: 'review',
        reviewReason: String(error?.message || 'Unknown result').slice(0, 200),
        reviewAt: FieldValue.serverTimestamp(),
      }).catch(() => {});
      return NextResponse.json({
        status: false,
        message: 'Rental status is being verified. Please check your transactions shortly.',
      }, { status: 202 });
    }
  } catch (error: any) {
    if (error instanceof UserFacing) return fail(error.message);
    console.error('SMS rent error:', error);
    return fail('Unable to complete rental. Please try again.', 500);
  }
}
