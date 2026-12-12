import { NextResponse } from 'next/server';
import { randomBytes } from 'crypto';
import { Timestamp } from 'firebase-admin/firestore';
import { getAdminAuth, getAdminDb } from '@/lib/firebase-admin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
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

    const clientKey = process.env.TIKTOK_CLIENT_KEY?.trim();
    const redirectUri = process.env.TIKTOK_REDIRECT_URI?.trim();

    if (!clientKey || !redirectUri) {
      return NextResponse.json(
        { message: 'TikTok connection is not configured.' },
        { status: 503 }
      );
    }

    const parsedRedirectUri = new URL(redirectUri);

    if (
      parsedRedirectUri.protocol !== 'https:' ||
      parsedRedirectUri.search ||
      parsedRedirectUri.hash
    ) {
      return NextResponse.json(
        { message: 'TikTok redirect URI configuration is invalid.' },
        { status: 500 }
      );
    }

    const state = randomBytes(32).toString('hex');
    const db = getAdminDb();

    await db.collection('tiktok_oauth_states').doc(state).create({
      userId,
      createdAt: Timestamp.now(),
      expiresAt: Timestamp.fromMillis(Date.now() + 10 * 60 * 1000),
    });

    const authorizeUrl = new URL(
      'https://www.tiktok.com/v2/auth/authorize/'
    );

    authorizeUrl.searchParams.set('client_key', clientKey);
    authorizeUrl.searchParams.set('response_type', 'code');
    authorizeUrl.searchParams.set('scope', 'user.info.basic');
    authorizeUrl.searchParams.set('redirect_uri', redirectUri);
    authorizeUrl.searchParams.set('state', state);

    return NextResponse.json({ authorizeUrl: authorizeUrl.toString() });
  } catch (error) {
    console.error('TikTok connect initialization failed:', error);

    return NextResponse.json(
      { message: 'Could not start TikTok connection.' },
      { status: 500 }
    );
  }
}
