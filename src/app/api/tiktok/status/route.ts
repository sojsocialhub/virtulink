import { NextResponse } from 'next/server';
import { getAdminAuth, getAdminDb } from '@/lib/firebase-admin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const authorization = request.headers.get('authorization');

    if (!authorization?.startsWith('Bearer ')) {
      return NextResponse.json(
        { message: 'Authentication required.' },
        { status: 401 }
      );
    }

    const idToken = authorization.substring('Bearer '.length);
    const decodedToken = await getAdminAuth().verifyIdToken(idToken);
    const userId = decodedToken.uid;

    const connectionDoc = await getAdminDb()
      .collection('tiktok_connections')
      .doc(userId)
      .get();

    if (!connectionDoc.exists) {
      return NextResponse.json({
        connected: false,
      });
    }

    const data = connectionDoc.data();

    return NextResponse.json({
      connected: true,
      displayName: typeof data?.displayName === 'string' ? data.displayName : '',
      avatarUrl: typeof data?.avatarUrl === 'string' ? data.avatarUrl : '',
      connectedAt: data?.connectedAt?.toDate?.()?.toISOString?.() ?? null,
    });
  } catch (error) {
    console.error('TikTok connection status failed:', error);

    return NextResponse.json(
      { message: 'Could not check TikTok connection status.' },
      { status: 500 }
    );
  }
}
