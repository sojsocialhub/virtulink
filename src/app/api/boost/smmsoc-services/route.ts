import { NextResponse } from 'next/server';
import { getAdminAuth, getAdminDb } from '@/lib/firebase-admin';
import { smmsocServices } from '@/lib/smmsoc';

export async function GET(request: Request) {
  try {
    const authorization = request.headers.get('authorization');

    if (!authorization?.startsWith('Bearer ')) {
      return NextResponse.json(
        {
          status: false,
          message: 'Authentication required.',
        },
        { status: 401 }
      );
    }

    const idToken = authorization.substring('Bearer '.length);
    const decodedToken = await getAdminAuth().verifyIdToken(idToken);
    const userId = decodedToken.uid;

    const db = getAdminDb();
    const userSnap = await db
      .collection('users')
      .doc(userId)
      .get();

    if (!userSnap.exists) {
      return NextResponse.json(
        {
          status: false,
          message: 'Admin account not found.',
        },
        { status: 403 }
      );
    }

    const userData = userSnap.data() || {};

    if (userData.role !== 'admin') {
      return NextResponse.json(
        {
          status: false,
          message: 'Admin access required.',
        },
        { status: 403 }
      );
    }

    const services = await smmsocServices();

    return NextResponse.json({
      status: true,
      services,
    });
  } catch (error: any) {
    console.error('SMMSOC services error:', error);

    return NextResponse.json(
      {
        status: false,
        message:
          error?.message ||
          'Unable to load SMMSOC services.',
      },
      { status: 500 }
    );
  }
}
