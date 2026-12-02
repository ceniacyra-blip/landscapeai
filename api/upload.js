// Saves the before/after photos so the landscaper gets links in the email.
// Runs on Vercel's server. Needs a Vercel Blob store (see setup steps).

const MAX_UPLOADS_PER_IP_PER_HOUR = 12;
const MAX_IMAGE_CHARS = 2500000; // about 1.8 MB

const hits = new Map();
function tooMany(ip) {
  const now = Date.now();
  const recent = (hits.get(ip) || []).filter(t => now - t < 3600000);
  if (recent.length >= MAX_UPLOADS_PER_IP_PER_HOUR) return true;
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5000) hits.clear();
  return false;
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

  const { image, kind, company } = req.body || {};
  if (!image || typeof image !== 'string') return res.status(400).json({ error: 'No photo received' });
  if (image.length > MAX_IMAGE_CHARS) return res.status(400).json({ error: 'Photo is too large' });
  const m = image.match(/^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/);
  if (!m) return res.status(400).json({ error: 'JPG photos only' });

  const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'unknown').split(',')[0].trim();
  if (tooMany(ip)) return res.status(429).json({ error: 'Too many uploads. Please try again later.' });

  const safeKind = kind === 'after' ? 'after' : 'before';
  const safeCompany = String(company || 'company').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 40) || 'company';

  try {
    const { put } = await import('@vercel/blob');
    const blob = await put(safeCompany + '/' + safeKind + '.jpg', Buffer.from(m[1], 'base64'), {
      access: 'public',
      addRandomSuffix: true,
      contentType: 'image/jpeg',
    });
    return res.status(200).json({ url: blob.url });
  } catch (e) {
    return res.status(500).json({ error: 'Could not save the photo' });
  }
};
