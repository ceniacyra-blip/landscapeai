// Runs on Vercel's server. Your secret key stays here, never in the web page.

// ===== SAFETY SETTINGS (change these numbers if you want) =====
const MAX_PER_IP_PER_HOUR = 6;     // designs one visitor can request per hour
const MAX_TOTAL_PER_DAY = 300;     // designs for ALL visitors per day (best effort)
const MAX_IMAGE_CHARS = 3500000;   // photo size cap (about 2.5 MB)

// Simple counters kept in the server's memory (reset when the server restarts)
const hits = new Map();
let dayStart = Date.now();
let dayCount = 0;

function tooMany(ip) {
  const now = Date.now();
  if (now - dayStart > 86400000) { dayStart = now; dayCount = 0; }
  if (dayCount >= MAX_TOTAL_PER_DAY) return 'The service is very busy today. Please try again tomorrow.';
  const recent = (hits.get(ip) || []).filter(t => now - t < 3600000);
  if (recent.length >= MAX_PER_IP_PER_HOUR) return 'You have made a lot of designs. Please try again in about an hour.';
  recent.push(now);
  hits.set(ip, recent);
  dayCount++;
  if (hits.size > 5000) hits.clear();
  return null;
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });

  // Only accept requests that come from your own website
  const origin = req.headers.origin;
  if (origin) {
    let host = '';
    try { host = new URL(origin).host; } catch (e) {}
    if (host !== req.headers.host) return res.status(403).json({ error: 'Not allowed' });
  }

  const key = process.env.GEMINI_API_KEY;
  if (!key) return res.status(500).json({ error: 'Missing GEMINI_API_KEY in Vercel settings' });

  const { image, wish } = req.body || {};
  if (!image || typeof image !== 'string') return res.status(400).json({ error: 'No photo received' });
  if (image.length > MAX_IMAGE_CHARS) return res.status(400).json({ error: 'Photo is too large. Please choose a smaller one.' });
  const m = image.match(/^data:(image\/(?:jpeg|png|webp));base64,(.+)$/);
  if (!m) return res.status(400).json({ error: 'Please upload a JPG or PNG photo' });

  const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'unknown').split(',')[0].trim();
  const blocked = tooMany(ip);
  if (blocked) return res.status(429).json({ error: blocked });

  const prompt =
    'Edit this photo of a real backyard into a realistic professional landscape design. ' +
    'Keep the house, fence, camera angle and lighting the same. ' +
    'Make these changes: ' + String(wish || 'a nice patio and plants').slice(0, 500) +
    '. Photorealistic.';

  const model = process.env.GEMINI_IMAGE_MODEL || 'gemini-3.1-flash-image';

  try {
    const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }, { inline_data: { mime_type: m[1], data: m[2] } }] }],
        generationConfig: { responseModalities: ['TEXT', 'IMAGE'] },
      }),
    });
    const d = await r.json();
    if (!r.ok) return res.status(502).json({ error: (d.error && d.error.message) || 'AI service error' });
    const parts = (d.candidates && d.candidates[0] && d.candidates[0].content && d.candidates[0].content.parts) || [];
    const p = parts.find(x => x.inlineData || x.inline_data);
    if (!p) return res.status(502).json({ error: 'The AI did not return an image. Please try again.' });
    const o = p.inlineData || p.inline_data;
    return res.status(200).json({ image: 'data:' + (o.mimeType || o.mime_type || 'image/png') + ';base64,' + o.data });
  } catch (e) {
    return res.status(500).json({ error: 'Could not reach the AI service' });
  }
};
