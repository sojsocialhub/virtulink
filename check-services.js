require('dotenv').config({ path: '.env.local' });

const { cert, initializeApp, getApps } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');

if (!getApps().length) {
  initializeApp({
    credential: cert({
      projectId: process.env.FIREBASE_PROJECT_ID,
      clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
      privateKey: Buffer.from(
        process.env.FIREBASE_PRIVATE_KEY_BASE64,
        'base64'
      ).toString('utf8'),
    }),
  });
}

async function main() {
  const db = getFirestore();

  const snap = await db.collection('social_services').limit(20).get();

  console.log('TOTAL FOUND:', snap.size);

  snap.forEach((doc) => {
    const d = doc.data();

    console.log({
      id: doc.id,
      platform: d.platform,
      service: d.service,
      providerServiceId: d.providerServiceId,
      category: d.category,
    });
  });
}

main().catch(console.error);
