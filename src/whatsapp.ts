import { Body, Controller, Get, HttpCode, Injectable, Post, Query, Req, Res, UnauthorizedException } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import * as crypto from 'crypto';
import { IST_TODAY, ageMonths, askClaude, db, waSend, waText } from './lib';

// Template variables may not contain newlines/tabs, and the body is limited in length.
const clean = (s: string) => s.replace(/\s*\n+\s*/g, ' | ').replace(/\t/g, ' ').slice(0, 900);

@Controller('whatsapp')
export class WhatsappController {
  @Get('webhook') verify(@Query() q, @Res() res) {
    if (q['hub.mode'] === 'subscribe' && q['hub.verify_token'] === process.env.WA_VERIFY_TOKEN) return res.send(q['hub.challenge']);
    return res.sendStatus(403);
  }

  @Post('webhook') @HttpCode(200) async incoming(@Req() req, @Body() body) {
    const sig = 'sha256=' + crypto.createHmac('sha256', process.env.META_APP_SECRET).update(req.rawBody).digest('hex');
    const given = String(req.headers['x-hub-signature-256'] || '');
    if (given.length !== sig.length || !crypto.timingSafeEqual(Buffer.from(given), Buffer.from(sig))) throw new UnauthorizedException();
    const m = body.entry?.[0]?.changes?.[0]?.value?.messages?.[0];
    if (m?.type === 'text') this.handle(m).catch(console.error); // answer in the background so Meta gets its 200 right away
    return;
  }

  private async handle(m: any) {
    // Meta retries deliveries; never answer the same message twice.
    if (!(await db.query('insert into wa_seen(id) values($1) on conflict do nothing returning id', [m.id])).rowCount) return;
    const text = String(m.text.body || '').trim();
    const cmd = text.toUpperCase();
    const u = (await db.query('select * from users where whatsapp=$1 and wa_verified', [m.from])).rows[0];

    if (cmd === 'STOP') {
      if (u) await db.query('update users set wa_optout=true where id=$1', [u.id]);
      return void (await waText(m.from, 'You will not get daily Bubbaroo messages on WhatsApp now. Reply START to turn them back on, or manage this in the app.'));
    }
    if (cmd === 'START' && u) {
      await db.query('update users set wa_optout=false where id=$1', [u.id]);
      return void (await waText(m.from, 'Daily Bubbaroo messages are back on 🌱'));
    }
    if (!u) return void (await waText(m.from, 'Hi! This is Bubbaroo. Open the app, verify this WhatsApp number under Account, and subscribe to chat with me 🌱'));
    if (!u.subscribed || u.banned) return void (await waText(m.from, 'Hi! Subscribe in the Bubbaroo app to chat with the assistant 🌱'));

    // "RECIPE" -> today's cooking steps, sent only on request so the daily message stays short
    if (cmd === 'RECIPE') {
      const items = (await db.query(`select items from daily_plan where user_id=$1 and day=${IST_TODAY}`, [u.id])).rows[0]?.items || [];
      const steps = items.filter((i) => i.steps).map((i) => `${i.title}\n${i.steps}`).join('\n\n');
      return void (await waText(m.from, steps || 'No cooking steps for today. Ask me anything!'));
    }

    // Cost guard: max 30 AI replies per subscriber per day
    const n = (await db.query(`insert into wa_usage(user_id,day,n) values($1,${IST_TODAY},1) on conflict (user_id,day) do update set n=wa_usage.n+1 returning n`, [u.id])).rows[0].n;
    if (n > 30) return void (await waText(m.from, "You've reached today's chat limit. I'll be back tomorrow! For urgent health issues, please call your doctor."));

    // Short memory: the last few messages from the past 2 days
    const rows = (await db.query(`select role, content from (select role, content, created_at from wa_messages where user_id=$1 and created_at > now() - interval '2 days' order by created_at desc limit 6) t order by created_at`, [u.id])).rows;
    while (rows.length && rows[0].role !== 'user') rows.shift();
    const reply = await askClaude(text.slice(0, 1000), u.baby_dob ? ageMonths(u.baby_dob) : null, { history: rows, name: u.baby_name, notes: u.baby_notes });
    if (!reply) return void (await waText(m.from, 'Sorry, I could not answer just now. Please try again in a minute. For anything urgent, call your doctor.'));
    await db.query('insert into wa_messages(user_id,role,content) values($1,$2,$3),($1,$4,$5)', [u.id, 'user', text.slice(0, 1000), 'assistant', reply]);
    await waText(m.from, reply);
  }
}

const SLOTS = ['breakfast', 'lunch', 'dinner', 'snack', 'play', 'care'];
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

@Injectable()
export class DailyPlan {
  // ONE message per day: meals, routine, play, and a vaccine note only 7 days before and on the due day.
  @Cron('0 7 * * *', { timeZone: 'Asia/Kolkata' })
  async run() {
    const lock = await db.connect();
    try {
      // Only one server instance may send; a restart mid-run resumes without double-sending.
      if (!(await lock.query('select pg_try_advisory_lock(7001) as ok')).rows[0].ok) return;
      const users = (await db.query(`select id, whatsapp, baby_dob from users u where subscribed and not banned and wa_verified and not wa_optout and baby_dob is not null
        and not exists (select 1 from daily_plan d where d.user_id=u.id and d.day=${IST_TODAY} and d.sent_at is not null)`)).rows;
      for (const u of users) {
        const items = (await db.query(`select distinct on (slot) slot, title, steps from library
          where reviewed and $1 between min_months and max_months order by slot, md5(id::text || $2 || ${IST_TODAY}::text)`, [ageMonths(u.baby_dob), u.id])).rows;
        const vax = (await db.query(`select string_agg(name, ', ') as names from vaccine_schedule
          where ($1::date + due_day) in (${IST_TODAY}, ${IST_TODAY} + 7)`, [u.baby_dob])).rows[0].names;
        if (!items.length && !vax) continue; // nothing reviewed to send, so no message
        await db.query(`insert into daily_plan(user_id,day,items) values($1,${IST_TODAY},$2) on conflict (user_id,day) do update set items=$2`, [u.id, JSON.stringify(items)]);
        const by = Object.fromEntries(items.map((i) => [i.slot, i.title]));
        const text = [...SLOTS.filter((s) => by[s]).map((s) => `${cap(s)}: ${by[s]}`), vax ? `Vaccine due soon: ${vax}` : ''].filter(Boolean).join(' | ');
        const ok = await waSend({ to: u.whatsapp, type: 'template', template: { name: process.env.WA_TEMPLATE, language: { code: 'en' },
          components: [{ type: 'body', parameters: [{ type: 'text', text: clean(text) }] }] } });
        if (ok) await db.query(`update daily_plan set sent_at=now() where user_id=$1 and day=${IST_TODAY}`, [u.id]);
        await new Promise((r) => setTimeout(r, 200));
      }
    } finally { await lock.query('select pg_advisory_unlock(7001)').catch(() => {}); lock.release(); }
  }

  // Keep chat history only 30 days.
  @Cron('30 3 * * *', { timeZone: 'Asia/Kolkata' })
  async purge() {
    await db.query(`delete from wa_messages where created_at < now() - interval '30 days'`);
    await db.query(`delete from wa_seen where at < now() - interval '3 days'`);
    await db.query(`delete from otps where expires_at < now() - interval '1 day'`);
  }
}
