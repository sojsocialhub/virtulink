import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { smsServicesRaw } from '@/lib/no1verify-sms';
import { normalizeSettings, sellingPriceNaira } from '@/lib/no1verify-pricing';
import { No1VerifyError } from '@/lib/no1verify';

export const dynamic = 'force-dynamic';

const CACHE_TTL_MS = 2 * 60 * 1000; // 2 minutes — prices move more than countries
const memCache = new Map<string, { at: number; data: any[] }>();

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const country = (searchParams.get('country') || '').trim();
    if (!/^\d{1,4}$/.test(country)) {
      return NextResponse.json({ status: false, message: 'Invalid country id.' }, { status: 400 });
    }

    // In-memory cache
    const hit = memCache.get(country);
    if (hit && Date.now() - hit.at < CACHE_TTL_MS) {
      return NextResponse.json({ status: true, services: hit.data, cached: 'memory' });
    }

    // Firestore cache
    const db = getAdminDb();
    const ref = db.collection('no1verify_sms_cache').doc(`services_${country}`);
    const snap = await ref.get();
    if (snap.exists) {
      const d = snap.data()!;
      const age = Date.now() - (d.updatedAt?.toMillis?.() ?? 0);
      if (age < CACHE_TTL_MS && Array.isArray(d.items)) {
        memCache.set(country, { at: Date.now(), data: d.items });
        return NextResponse.json({ status: true, services: d.items, cached: 'firestore' });
      }
    }

    // Fresh from supplier
    const raw = await smsServicesRaw(country);

    // Load markup settings
    const settingsSnap = await getAdminDb().collection('no1verify_settings').doc('pricing').get();
    const settings = normalizeSettings(settingsSnap.exists ? settingsSnap.data() : {});

    // Apply markup. Cost price is in naira (supplier returns NGN).
    // sellingPriceNaira expects cost in kobo (it divides by 100 internally),
    // so multiply naira by 100 to match the existing convention.
    const data = raw
      .map((s) => {
        const costKobo = Math.round(s.price * 100);
        const sell = sellingPriceNaira(`${country}:${s.id}`, costKobo, settings);
        return { id: s.id, name: s.name, costKobo, price: sell };
      })
      .filter((s) => s.price > 0)
      .sort((a, b) => a.price - b.price);

    memCache.set(country, { at: Date.now(), data });
    await ref.set({ items: data, updatedAt: new Date() }).catch(() => {});

    return NextResponse.json({ status: true, services: data, cached: 'fresh' });
  } catch (error: any) {
    console.error('No1Verify SMS services error:', error);
    const message =
      error instanceof No1VerifyError
        ? 'Service list is temporarily unavailable.'
        : 'Unable to load services.';
    return NextResponse.json({ status: false, message }, { status: 502 });
  }
}
