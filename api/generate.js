module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  const key = process.env.OPENAI_API_KEY;
  if (!key) return res.status(500).json({ error: 'Missing OPENAI_API_KEY in Vercel settings' });

  const { image, wish } = req.body || {};
  if (!image) return res.status(400).json({ error: 'No photo received' });

  const prompt =
    'Edit this photo of a real backyard into a realistic professional landscape design. ' +
    'Keep the house, fence, camera angle and lighting the same. ' +
    'Make these changes: ' + String(wish || 'a nice patio and plants').slice(0, 500) +
    '. Photorealistic.';

  try {
    const r = await fetch('https://api.openai.com/v1/images/edits', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: process.env.OPENAI_IMAGE_MODEL || 'gpt-image-2',
        images: [{ image_url: image }],
        prompt,
        output_format: 'jpeg',
      }),
    });
    const d = await r.json();
    if (!r.ok) return res.status(502).json({ error: (d.error && d.error.message) || 'AI service error' });
    return res.status(200).json({ image: 'data:image/jpeg;base64,' + d.data[0].b64_json });
  } catch (e) {
    return res.status(500).json({ error: 'Could not reach the AI service' });
  }
};
