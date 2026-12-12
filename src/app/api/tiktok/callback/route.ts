import { NextResponse } from 'next/server';
import { Timestamp } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebase-admin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function profileRedirect(request: Request, result: string) {
  const url = new URL('/profile', request.url);
  url.searchParams.set('tiktok', result);
  return NextResponse.redirect(url);
}

export async function GET(request: Request) {
  const requestUrl = new URL(request.url);
  const code = requestUrl.searchParams.get('code');
  const state = requestUrl.searchParams.get('state');
  const providerError = requestUrl.searchParams.get('error');

  if (providerError) {
    return profileRedirect(request, 'cancelled');
  }

  if (!code || !state || !/^[a-f0-9]{64}$/.test(state)) {
    return profileRedirect(request, 'invalid_request');
  }

  try {
    const clientKey = process.env.TIKTOK_CLIENT_KEY?.trim();
    const clientSecret = process.env.TIKTOK_CLIENT_SECRET?.trim();
    const redirectUri = process.env.TIKTOK_REDIRECT_URI?.trim();

    if (!clientKey || !clientSecret || !redirectUri) {
      return profileRedirect(request, 'not_configured');
    }

    const db = getAdminDb();
    const stateRef = db.collection('tiktok_oauth_states').doc(state);

    const userId = await db.runTransaction(async (transaction) => {
      const stateDoc = await transaction.get(stateRef);

      if (!stateDoc.exists) return null;

      const stateData = stateDoc.data();
      const expiresAt = stateData?.expiresAt as Timestamp | undefined;

      if (
        !stateData?.userId ||
        !expiresAt ||
        expiresAt.toMillis() <= Date.now()
      ) {
        transaction.delete(stateRef);
        return null;
      }

      transaction.delete(stateRef);
      return stateData.userId as string;
    });

    if (!userId) {
      return profileRedirect(request, 'expired_or_invalid_state');
    }

    const tokenBody = new URLSearchParams({
      client_key: clientKey,
      client_secret: clientSecret,
      code,
      grant_type: 'authorization_code',
      redirect_uri: redirectUri,
    });

    const tokenResponse = await fetch(
      'https://open.tiktokapis.com/v2/oauth/token/',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'Cache-Control': 'no-cache',
        },
        body: tokenBody.toString(),
        cache: 'no-store',
      }
    );

    const tokenData = await tokenResponse.json();

    if (
      !tokenResponse.ok ||
      !tokenData.access_token ||
      !tokenData.refresh_token ||
      !tokenData.open_id ||
      !tokenData.expires_in
    ) {
      console.error('TikTok token exchange failed:', {
        status: tokenResponse.status,
        error: tokenData.error,
        description: tokenData.error_description,
      });
      return profileRedirect(request, 'token_failed');
    }

    const profileUrl = new URL(
      'https://open.tiktokapis.com/v2/user/info/'
    );
    profileUrl.searchParams.set(
      'fields',
      'open_id,display_name,avatar_url'
    );

    const profileResponse = await fetch(profileUrl, {
      headers: {
        Authorization: `Bearer ${tokenData.access_token}`,
      },
      cache: 'no-store',
    });

    const profileData = await profileResponse.json();
    const profile = profileData?.data?.user;

    if (
      !profileResponse.ok ||
      profileData?.error?.code !== 'ok' ||
      !profile?.open_id ||
      profile.open_id !== tokenData.open_id
    ) {
      console.error('TikTok profile request failed:', {
        status: profileResponse.status,
        error: profileData?.error?.code,
        description: profileData?.error?.message,
      });
      return profileRedirect(request, 'profile_failed');
    }

    const now = Timestamp.now();

    await db.collection('tiktok_connections').doc(userId).set({
      userId,
      openId: tokenData.open_id,
      displayName: profile.display_name ?? '',
      avatarUrl: profile.avatar_url ?? '',
      accessToken: tokenData.access_token,
      refreshToken: tokenData.refresh_token,
      accessTokenExpiresAt: Timestamp.fromMillis(
        Date.now() + Number(tokenData.expires_in) * 1000
      ),
      refreshTokenExpiresAt: Timestamp.fromMillis(
        Date.now() + Number(tokenData.refresh_expires_in ?? 0) * 1000
      ),
      scopes: typeof tokenData.scope === 'string'
        ? tokenData.scope.split(',')
        : [],
      connectedAt: now,
      updatedAt: now,
    });

    return profileRedirect(request, 'connected');
  } catch (error) {
    console.error('TikTok callback failed:', error);
    return profileRedirect(request, 'connection_failed');
  }
}
