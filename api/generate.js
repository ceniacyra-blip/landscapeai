module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  const key = process.env.GEMINI_API_KEY;
  if (!key) return res.status(500).json({ error: 'Missing GEMINI_API_KEY in Vercel settings' });

  const { image, wish } = req.body || {};
  if (!image) return res.status(400).json({ error: 'No photo received' });

  const prompt =
    'Edit this photo of a real backyard into a realistic professional landscape design. ' +
    'Keep the house, fence, camera angle and lighting the same. ' +
    'Make these changes: ' + String(wish || 'a nice patio and plants').slice(0, 500) +
    '. Photorealistic.';

  const model = process.env.GEMINI_IMAGE_MODEL || 'gemini-3.1-flash-image';
  const base64 = String(image).split(',')[1];

  try {
    const r = await fetch(
      'https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent',
      {
        method: 'POST',
        headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [
            { text: prompt },
            { inline_data: { mime_type: 'image/jpeg', data: base64 } }
          ] }],
          generationConfig: { responseModalities: ['TEXT', 'IMAGE'] }
        }),
      }
    );
    const d = await r.json();
    if (!r.ok) return res.status(502).json({ error: (d.error && d.error.message) || 'AI service error' });
    const parts = (d.candidates && d.candidates[0] && d.candidates[0].content && d.candidates[0].content.parts) || [];
    const part = parts.find(p => p.inlineData || p.inline_data);
    if (!part) return res.status(502).json({ error: 'The AI did not return an image. Try a different wish.' });
    const img = part.inlineData || part.inline_data;
    const mime = img.mimeType || img.mime_type || 'image/png';
    return res.status(200).json({ image: 'data:' + mime + ';base64,' + img.data });
  } catch (e) {
    return res.status(500).json({ error: 'Could not reach the AI service' });
  }
};
