import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { smsCountriesRaw } from '@/lib/no1verify-sms';
import { No1VerifyError } from '@/lib/no1verify';

export const dynamic = 'force-dynamic';

const CACHE_KEY = 'countries';
const CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes
let memCache: { at: number; data: { id: string; name: string }[] } | null = null;

export async function GET() {
  try {
    if (memCache && Date.now() - memCache.at < CACHE_TTL_MS) {
      return NextResponse.json({ status: true, countries: memCache.data, cached: 'memory' });
    }

    const db = getAdminDb();
    const ref = db.collection('no1verify_sms_cache').doc(CACHE_KEY);
    const snap = await ref.get();
    if (snap.exists) {
      const d = snap.data()!;
      const age = Date.now() - (d.updatedAt?.toMillis?.() ?? 0);
      if (age < CACHE_TTL_MS && Array.isArray(d.items)) {
        memCache = { at: Date.now(), data: d.items };
        return NextResponse.json({ status: true, countries: d.items, cached: 'firestore' });
      }
    }

    const raw = await smsCountriesRaw();
    const data = raw
      .filter((c) => c.visible)
      .map((c) => ({ id: c.id, name: c.name }))
      .sort((a, b) => a.name.localeCompare(b.name));

    memCache = { at: Date.now(), data };
    await ref.set({ items: data, updatedAt: new Date() }).catch(() => {});

    return NextResponse.json({ status: true, countries: data, cached: 'fresh' });
  } catch (error: any) {
    console.error('No1Verify SMS countries error:', error);
    const message =
      error instanceof No1VerifyError
        ? 'Number catalog is temporarily unavailable.'
        : 'Unable to load countries.';
    return NextResponse.json({ status: false, message }, { status: 502 });
  }
}
