import { NextResponse } from 'next/server';
import { getAdminAuth, getAdminDb } from '@/lib/firebase-admin';
import { no1verifyProducts } from '@/lib/no1verify';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const authHeader = request.headers.get('authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return NextResponse.json({ status: false, message: 'Auth required' }, { status: 401 });
    }
    const token = authHeader.substring('Bearer '.length);
    const decoded = await getAdminAuth().verifyIdToken(token);
    const db = getAdminDb();
    const userSnap = await db.collection('users').doc(decoded.uid).get();
    if (userSnap.data()?.role !== 'admin') {
      return NextResponse.json({ status: false, message: 'Admin access required' }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const page = Math.max(parseInt(searchParams.get('page') || '1', 10) || 1, 1);
    const limit = 20;
    const q = (searchParams.get('q') || '').slice(0, 80);

    const result = await no1verifyProducts({ page, limit, q });
    const pricingSnap = await db.collection('no1verify_settings').doc('pricing').get();
    const overrides: Record<string, number> = pricingSnap.data()?.overrides || {};
    const markupPercent = Number(pricingSnap.data()?.markupPercent ?? 30);

    const items = (result.items || [])
      .filter((p: any) => p && p.is_active !== false)
      .map((p: any) => {
        const costNaira = Math.ceil(Math.max(Number(p.market_price_cents) || 0, 0) / 100);
        const fixed = overrides[String(p.id)];
        const defaultSelling = Math.ceil(costNaira * (1 + markupPercent / 100));
        return {
          id: p.id,
          title: String(p.title || ''),
          category: String(p.provider_category || ''),
          cost: costNaira,
          fixedPrice: fixed && fixed > 0 ? Math.ceil(fixed) : null,
          defaultSelling,
          stock: Number(p.stock_value || 0),
          outOfStock: Boolean(p.is_out_of_stock) || Number(p.stock_value || 0) <= 0,
        };
      });

    const pag: any = result.pagination || {};
    let totalPages = 1;
    if (Number.isFinite(Number(pag.total_pages))) totalPages = Number(pag.total_pages);
    else if (Number.isFinite(Number(pag.totalPages))) totalPages = Number(pag.totalPages);
    else if (Number.isFinite(Number(pag.last_page))) totalPages = Number(pag.last_page);
    else if (Number.isFinite(Number(pag.lastPage))) totalPages = Number(pag.lastPage);
    else if (Number.isFinite(Number(pag.total)) && Number(pag.total) > 0) {
      totalPages = Math.ceil(Number(pag.total) / limit);
    } else if (Number.isFinite(Number(pag.total_items)) && Number(pag.total_items) > 0) {
      totalPages = Math.ceil(Number(pag.total_items) / limit);
    } else if (items.length === limit) {
      totalPages = page + 1;
    }

    return NextResponse.json({
      status: true,
      items,
      pagination: { page, limit, totalPages, raw: pag },
    });
  } catch (error: any) {
    console.error('Admin catalog error:', error);
    return NextResponse.json({ status: false, message: error?.message || 'Unable to load catalog' }, { status: 500 });
  }
}
