import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { smsServicesRaw } from '@/lib/no1verify-sms';
import { normalizeSettings, sellingPriceNaira } from '@/lib/no1verify-pricing';
import { No1VerifyError } from '@/lib/no1verify';

export const dynamic = 'force-dynamic';

const CACHE_TTL_MS = 2 * 60 * 1000;
const memCache = new Map<string, { at: number; data: any[] }>();

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const country = (searchParams.get('country') || '').trim();
    const route = (searchParams.get('route') || 'route_1').trim(); // Default to route_1

    if (!/^\d{1,4}$/.test(country)) {
      return NextResponse.json({ status: false, message: 'Invalid country id.' }, { status: 400 });
    }

    const cacheKey = `${country}:${route}`;
    const hit = memCache.get(cacheKey);
    if (hit && Date.now() - hit.at < CACHE_TTL_MS) {
      return NextResponse.json({ status: true, services: hit.data, cached: 'memory' });
    }

    const raw = await smsServicesRaw(country); // Note: We aren't passing route to supplier yet, as API doesn't fully support it.
    
    const db = getAdminDb();
    const settingsSnap = await db.collection('no1verify_settings').doc('pricing').get();
    const settings = normalizeSettings(settingsSnap.exists ? settingsSnap.data() : {});
    const overrides = settings.overrides || {};
    const markup = settings.markupPercent || 30;

    const data = raw
      .map((s) => {
        const costKobo = Math.round(s.price * 100);
        const overrideKey = `${country}:${s.id}`;
        
        let price = 0;
        if (overrides[overrideKey] !== undefined) {
          price = Number(overrides[overrideKey]); // Use manual override
        } else {
          price = sellingPriceNaira(overrideKey, costKobo, settings); // Use default % markup
        }

        return { id: s.id, name: s.name, costKobo, price };
      })
      .filter((s) => s.price > 0)
      .sort((a, b) => a.price - b.price);

    memCache.set(cacheKey, { at: Date.now(), data });
    
    // Also save to Firestore cache
    await db.collection('no1verify_sms_cache').doc(`services_${country}_${route}`).set({ items: data, updatedAt: new Date() }).catch(() => {});

    return NextResponse.json({ status: true, services: data, cached: 'fresh' });
  } catch (error: any) {
    console.error('No1Verify SMS services error:', error);
    return NextResponse.json({ status: false, message: 'Unable to load services.' }, { status: 502 });
  }
}
