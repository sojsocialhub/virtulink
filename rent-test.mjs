const KEY = process.env.NO1VERIFY_API_KEY;
const ref = 'test-' + Date.now();
const res = await fetch('https://no1verify.com/api/v1/sms/rentals', {
  method: 'POST',
  headers: {
    Accept: 'application/json',
    'Content-Type': 'application/json',
    Authorization: `Bearer ${KEY}`,
    'Idempotency-Key': ref,
  },
  body: JSON.stringify({ service: 'lf', country: '187' }), // UK TikTok
});
const text = await res.text();
console.log(text);
