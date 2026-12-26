"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.DailyPlan = exports.WhatsappController = void 0;
const common_1 = require("@nestjs/common");
const schedule_1 = require("@nestjs/schedule");
const crypto = __importStar(require("crypto"));
const lib_1 = require("./lib");
// Template variables may not contain newlines/tabs, and the body is limited in length.
const clean = (s) => s.replace(/\s*\n+\s*/g, ' | ').replace(/\t/g, ' ').slice(0, 900);
let WhatsappController = class WhatsappController {
    verify(q, res) {
        if (q['hub.mode'] === 'subscribe' && q['hub.verify_token'] === process.env.WA_VERIFY_TOKEN)
            return res.send(q['hub.challenge']);
        return res.sendStatus(403);
    }
    async incoming(req, body) {
        const sig = 'sha256=' + crypto.createHmac('sha256', process.env.META_APP_SECRET).update(req.rawBody).digest('hex');
        const given = String(req.headers['x-hub-signature-256'] || '');
        if (given.length !== sig.length || !crypto.timingSafeEqual(Buffer.from(given), Buffer.from(sig)))
            throw new common_1.UnauthorizedException();
        const m = body.entry?.[0]?.changes?.[0]?.value?.messages?.[0];
        if (m?.type === 'text')
            this.handle(m).catch(console.error); // answer in the background so Meta gets its 200 right away
        return;
    }
    async handle(m) {
        // Meta retries deliveries; never answer the same message twice.
        if (!(await lib_1.db.query('insert into wa_seen(id) values($1) on conflict do nothing returning id', [m.id])).rowCount)
            return;
        const text = String(m.text.body || '').trim();
        const cmd = text.toUpperCase();
        const u = (await lib_1.db.query('select * from users where whatsapp=$1 and wa_verified', [m.from])).rows[0];
        if (cmd === 'STOP') {
            if (u)
                await lib_1.db.query('update users set wa_optout=true where id=$1', [u.id]);
            return void (await (0, lib_1.waText)(m.from, 'You will not get daily Bubbaroo messages on WhatsApp now. Reply START to turn them back on, or manage this in the app.'));
        }
        if (cmd === 'START' && u) {
            await lib_1.db.query('update users set wa_optout=false where id=$1', [u.id]);
            return void (await (0, lib_1.waText)(m.from, 'Daily Bubbaroo messages are back on 🌱'));
        }
        if (!u)
            return void (await (0, lib_1.waText)(m.from, 'Hi! This is Bubbaroo. Open the app, verify this WhatsApp number under Account, and subscribe to chat with me 🌱'));
        if (!u.subscribed || u.banned)
            return void (await (0, lib_1.waText)(m.from, 'Hi! Subscribe in the Bubbaroo app to chat with the assistant 🌱'));
        // "RECIPE" -> today's cooking steps, sent only on request so the daily message stays short
        if (cmd === 'RECIPE') {
            const items = (await lib_1.db.query(`select items from daily_plan where user_id=$1 and day=${lib_1.IST_TODAY}`, [u.id])).rows[0]?.items || [];
            const steps = items.filter((i) => i.steps).map((i) => `${i.title}\n${i.steps}`).join('\n\n');
            return void (await (0, lib_1.waText)(m.from, steps || 'No cooking steps for today. Ask me anything!'));
        }
        // Cost guard: max 30 AI replies per subscriber per day
        const n = (await lib_1.db.query(`insert into wa_usage(user_id,day,n) values($1,${lib_1.IST_TODAY},1) on conflict (user_id,day) do update set n=wa_usage.n+1 returning n`, [u.id])).rows[0].n;
        if (n > 30)
            return void (await (0, lib_1.waText)(m.from, "You've reached today's chat limit. I'll be back tomorrow! For urgent health issues, please call your doctor."));
        // Short memory: the last few messages from the past 2 days
        const rows = (await lib_1.db.query(`select role, content from (select role, content, created_at from wa_messages where user_id=$1 and created_at > now() - interval '2 days' order by created_at desc limit 6) t order by created_at`, [u.id])).rows;
        while (rows.length && rows[0].role !== 'user')
            rows.shift();
        const reply = await (0, lib_1.askClaude)(text.slice(0, 1000), u.baby_dob ? (0, lib_1.ageMonths)(u.baby_dob) : null, { history: rows, name: u.baby_name, notes: u.baby_notes });
        if (!reply)
            return void (await (0, lib_1.waText)(m.from, 'Sorry, I could not answer just now. Please try again in a minute. For anything urgent, call your doctor.'));
        await lib_1.db.query('insert into wa_messages(user_id,role,content) values($1,$2,$3),($1,$4,$5)', [u.id, 'user', text.slice(0, 1000), 'assistant', reply]);
        await (0, lib_1.waText)(m.from, reply);
    }
};
exports.WhatsappController = WhatsappController;
__decorate([
    (0, common_1.Get)('webhook'),
    __param(0, (0, common_1.Query)()),
    __param(1, (0, common_1.Res)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", void 0)
], WhatsappController.prototype, "verify", null);
__decorate([
    (0, common_1.Post)('webhook'),
    (0, common_1.HttpCode)(200),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", Promise)
], WhatsappController.prototype, "incoming", null);
exports.WhatsappController = WhatsappController = __decorate([
    (0, common_1.Controller)('whatsapp')
], WhatsappController);
const SLOTS = ['breakfast', 'lunch', 'dinner', 'snack', 'play', 'care'];
const cap = (s) => s[0].toUpperCase() + s.slice(1);
let DailyPlan = class DailyPlan {
    // ONE message per day: meals, routine, play, and a vaccine note only 7 days before and on the due day.
    async run() {
        const lock = await lib_1.db.connect();
        try {
            // Only one server instance may send; a restart mid-run resumes without double-sending.
            if (!(await lock.query('select pg_try_advisory_lock(7001) as ok')).rows[0].ok)
                return;
            const users = (await lib_1.db.query(`select id, whatsapp, baby_dob from users u where subscribed and not banned and wa_verified and not wa_optout and baby_dob is not null
        and not exists (select 1 from daily_plan d where d.user_id=u.id and d.day=${lib_1.IST_TODAY} and d.sent_at is not null)`)).rows;
            for (const u of users) {
                const items = (await lib_1.db.query(`select distinct on (slot) slot, title, steps from library
          where reviewed and $1 between min_months and max_months order by slot, md5(id::text || $2 || ${lib_1.IST_TODAY}::text)`, [(0, lib_1.ageMonths)(u.baby_dob), u.id])).rows;
                const vax = (await lib_1.db.query(`select string_agg(name, ', ') as names from vaccine_schedule
          where ($1::date + due_day) in (${lib_1.IST_TODAY}, ${lib_1.IST_TODAY} + 7)`, [u.baby_dob])).rows[0].names;
                if (!items.length && !vax)
                    continue; // nothing reviewed to send, so no message
                await lib_1.db.query(`insert into daily_plan(user_id,day,items) values($1,${lib_1.IST_TODAY},$2) on conflict (user_id,day) do update set items=$2`, [u.id, JSON.stringify(items)]);
                const by = Object.fromEntries(items.map((i) => [i.slot, i.title]));
                const text = [...SLOTS.filter((s) => by[s]).map((s) => `${cap(s)}: ${by[s]}`), vax ? `Vaccine due soon: ${vax}` : ''].filter(Boolean).join(' | ');
                const ok = await (0, lib_1.waSend)({ to: u.whatsapp, type: 'template', template: { name: process.env.WA_TEMPLATE, language: { code: 'en' },
                        components: [{ type: 'body', parameters: [{ type: 'text', text: clean(text) }] }] } });
                if (ok)
                    await lib_1.db.query(`update daily_plan set sent_at=now() where user_id=$1 and day=${lib_1.IST_TODAY}`, [u.id]);
                await new Promise((r) => setTimeout(r, 200));
            }
        }
        finally {
            await lock.query('select pg_advisory_unlock(7001)').catch(() => { });
            lock.release();
        }
    }
    // Keep chat history only 30 days.
    async purge() {
        await lib_1.db.query(`delete from wa_messages where created_at < now() - interval '30 days'`);
        await lib_1.db.query(`delete from wa_seen where at < now() - interval '3 days'`);
        await lib_1.db.query(`delete from otps where expires_at < now() - interval '1 day'`);
    }
};
exports.DailyPlan = DailyPlan;
__decorate([
    (0, schedule_1.Cron)('0 7 * * *', { timeZone: 'Asia/Kolkata' }),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], DailyPlan.prototype, "run", null);
__decorate([
    (0, schedule_1.Cron)('30 3 * * *', { timeZone: 'Asia/Kolkata' }),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], DailyPlan.prototype, "purge", null);
exports.DailyPlan = DailyPlan = __decorate([
    (0, common_1.Injectable)()
], DailyPlan);
