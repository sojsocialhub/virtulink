import { NextResponse } from 'next/server';
import { smsServicesRaw } from '@/lib/no1verify-sms';
import { getAdminDb } from '@/lib/firebase-admin';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const country = searchParams.get('country') || '187'; // Default US
    const raw = await smsServicesRaw(country);

    const db = getAdminDb();
    const pricingSnap = await db.collection('no1verify_settings').doc('pricing').get();
    const pricing = pricingSnap.data() || {};
    const overrides = pricing.overrides || {};
    const markup = pricing.markupPercent || 30;

    const data = raw.map(s => {
      const costNaira = s.price;
      const defaultSell = Math.ceil(costNaira * (1 + markup / 100));
      const overrideKey = `${country}:${s.id}`;
      const finalSell = overrides[overrideKey] !== undefined ? overrides[overrideKey] : defaultSell;

      return {
        id: s.id,
        name: s.name,
        cost: costNaira,
        defaultSell,
        customSell: overrides[overrideKey] !== undefined ? finalSell : null, // null means using global markup
        finalSell
      };
    });

    return NextResponse.json({ status: true, services: data });
  } catch (error: any) {
    return NextResponse.json({ status: false, message: error.message }, { status: 502 });
  }
}
