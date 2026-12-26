import { Pool, types } from 'pg';
// Return DATE columns as plain 'YYYY-MM-DD' strings, so a server in any time zone never shifts a birth date by a day.
types.setTypeParser(1082, (v: string) => v);
export const db = new Pool({ connectionString: process.env.DATABASE_URL, max: 10 });
export const IST_TODAY = "(now() at time zone 'Asia/Kolkata')::date";
export const ageMonths = (dob: string | Date) => Math.max(0, Math.floor((Date.now() - new Date(dob).getTime()) / 2629800000));

export async function sendMail(to: string, subject: string, html: string) {
  await fetch('https://api.resend.com/emails', { method: 'POST',
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: process.env.MAIL_FROM, to, subject, html }) }).catch(console.error);
}

// ---- WhatsApp (Meta Cloud API) ----
export const waSend = async (payload: any): Promise<boolean> => {
  try {
    const r = await fetch(`https://graph.facebook.com/v21.0/${process.env.WA_PHONE_ID}/messages`, { method: 'POST',
      headers: { Authorization: `Bearer ${process.env.WA_TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ messaging_product: 'whatsapp', ...payload }) });
    if (!r.ok) console.error('WhatsApp send failed', r.status, await r.text());
    return r.ok;
  } catch (e) { console.error('WhatsApp send error', e); return false; }
};
export const waText = (to: string, body: string) => waSend({ to, type: 'text', text: { body: body.slice(0, 4000) } });

// ---- Claude ----
const SYSTEM = `You are Bubbaroo, a friendly baby-care assistant for parents in India. You give age-appropriate meal ideas
(breakfast, lunch, dinner, snacks) and play activities, and help with everyday baby questions. Keep answers short and plain text (no markdown).
SAFETY: You are not a doctor. NEVER give medicine names with doses. For fever, breathing trouble, dehydration, seizures, blood in stool/vomit,
unusual drowsiness, or any baby under 3 months with fever, tell the parent to see a doctor or go to emergency care now.
Never suggest honey under 12 months, cow's milk as a drink under 12 months, or whole nuts/choking hazards. Never suggest foods the parent notes say the baby is allergic to.
End health answers with: "This is general info, not medical advice."`;

export async function askClaude(prompt: string, months: number | null, o: { history?: { role: string; content: string }[]; name?: string; notes?: string } = {}): Promise<string | null> {
  const ctx = [months === null ? 'The parent is expecting a baby (pregnancy stage).' : `The baby is ${months} months old.`,
    o.name ? `Baby's name: ${o.name}.` : '', o.notes ? `Parent's notes about the baby (treat as facts): ${o.notes}` : ''].filter(Boolean).join(' ');
  try {
    const r = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST',
      headers: { 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({ model: 'claude-haiku-5-5', max_tokens: 500, system: `${SYSTEM}\n${ctx}`, messages: [...(o.history || []), { role: 'user', content: prompt }] }) });
    const d = await r.json();
    return d.content?.[0]?.text ?? null;
  } catch (e) { console.error('Claude error', e); return null; }
}

const SLUGS = ['illness', 'feeding', 'essentials', 'shopping', 'sleep', 'pregnancy', 'moms'];
export async function classify(text: string) {
  try {
    const r = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST',
      headers: { 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({ model: 'claude-haiku-5-5', max_tokens: 10, system: `Sort a parent's post into exactly one group: ${SLUGS.join(', ')}. Reply with only the slug.`, messages: [{ role: 'user', content: text }] }) });
    const s = ((await r.json()).content?.[0]?.text || '').trim().toLowerCase();
    return SLUGS.includes(s) ? s : 'moms';
  } catch { return 'moms'; }
}
