import axios from 'axios';

const rateLimiter = new Map();

function isCronRelated(input) {
  const keywords = ['every', 'pm', 'am', 'daily', 'weekly', 'cron', 'schedule', 'time', 'minute', 'hour', 'day'];
  const lc = input.toLowerCase();
  return keywords.some((word) => lc.includes(word));
}

export async function parseCron(req, res) {
  const { input, timezone_offset } = req.body;
  const ip = req.headers['x-forwarded-for']?.split(',')[0] || req.socket.remoteAddress;

  if (!input || !timezone_offset) {
    return res.status(400).json({ error: 'Missing input or timezone_offset' });
  }

  if (!isCronRelated(input)) {
    return res.status(400).json({ error: 'Input must be related to time or scheduling' });
  }
  
  const now = Date.now();
  const history = rateLimiter.get(ip) || [];

  const recent = history.filter(ts => now - ts < 1000);
  if (recent.length >= 3) {
    return res.status(429).json({ error: 'Rate limit exceeded (3 req/s)' });
  }

  rateLimiter.set(ip, [...recent, now]);

  const prompt = `
You're an expert at converting natural language to cron expressions.
Given the user input and timezone offset, output a cron object with fields:
minute, hour, day_of_month, month, day_of_week.

Ensure the time is adjusted **from the given timezone_offset to UTC**.
Use 24-hour time. Don't explain anything. Output only JSON.

Input: "${input}"
Timezone offset: "${timezone_offset}"
`;

  try {
    const response = await axios.post(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${process.env.API_KEY}`,
      {
        contents: [{ parts: [{ text: prompt }] }]
      }
    );

        const raw = response.data?.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
        const cleaned = raw.replace(/```json|```/g, '').trim();
        const parsed = JSON.parse(cleaned);


    res.status(200).json(parsed);
  } catch (err) {
    console.error(err.response?.data || err.message);
    res.status(500).json({ error: err.response || err.message });
  }
}
