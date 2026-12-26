import { BadRequestException, Body, CanActivate, ConflictException, Controller, ExecutionContext, Get, HttpException, Injectable, Post, Req, UnauthorizedException, UseGuards } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import * as crypto from 'crypto';
import * as jwt from 'jsonwebtoken';
import { db, sendMail, waSend } from './lib';

@Injectable()
export class JwtGuard implements CanActivate {
  async canActivate(c: ExecutionContext) {
    const r = c.switchToHttp().getRequest();
    try { r.user = jwt.verify((r.headers.authorization || '').replace('Bearer ', ''), process.env.JWT_SECRET); }
    catch { throw new UnauthorizedException(); }
    // deleted accounts must not keep working with an old token
    if (!(await db.query('select 1 from users where id=$1', [r.user.id])).rowCount) throw new UnauthorizedException();
    return true;
  }
}
const token = (u) => jwt.sign({ id: u.id, email: u.email }, process.env.JWT_SECRET, { expiresIn: '30d' });
const validDate = (s) => !!s && !isNaN(Date.parse(s));
const hash = (code: string) => crypto.createHash('sha256').update(code + process.env.JWT_SECRET).digest('hex');

@Controller('auth')
export class AuthController {
  // whatsapp must include country code, e.g. 919876543210
  @Post('register') async register(@Body() b) {
    const wa = String(b.whatsapp || '').replace(/\D/g, '');
    if (!/^\S+@\S+\.\S+$/.test(b.email || '') || (b.password || '').length < 8 || wa.length < 11 || wa.length > 15)
      throw new BadRequestException('Check your email, a password of 8+ characters, and your WhatsApp number with country code');
    if (!validDate(b.babyDob) && !validDate(b.dueDate)) throw new BadRequestException("Enter the baby's birth date or your due date");
    if (validDate(b.babyDob) && Date.parse(b.babyDob) > Date.now()) throw new BadRequestException("Baby's birth date cannot be in the future");
    if (b.consent !== true) throw new BadRequestException('Please agree to the Terms, Privacy Policy and WhatsApp messages to continue');
    try {
      const { rows } = await db.query('insert into users(email,password_hash,whatsapp,baby_dob,due_date,wa_consent_at) values($1,$2,$3,$4,$5,now()) returning id,email',
        [b.email.toLowerCase(), await bcrypt.hash(b.password, 10), wa, validDate(b.babyDob) ? b.babyDob : null, validDate(b.dueDate) ? b.dueDate : null]);
      sendMail(b.email, 'Welcome to Bubbaroo 🌱', '<p>Welcome! Subscribe in the app to unlock the full community and your daily WhatsApp plan.</p>');
      return { token: token(rows[0]) };
    } catch (e) { if (e.code === '23505') throw new ConflictException('This email is already registered'); throw e; }
  }
  @Post('login') async login(@Body() b) {
    const { rows } = await db.query('select * from users where email=$1', [(b.email || '').toLowerCase()]);
    if (!rows[0] || !(await bcrypt.compare(b.password || '', rows[0].password_hash))) throw new UnauthorizedException('Wrong email or password');
    return { token: token(rows[0]) };
  }
  @UseGuards(JwtGuard) @Get('me') async me(@Req() req) {
    return (await db.query(`select id,email,whatsapp,wa_verified,wa_optout,baby_dob,due_date,baby_name,baby_notes,subscribed from users where id=$1`, [req.user.id])).rows[0];
  }

  // ---- Prove the parent owns the WhatsApp number (one-time code sent as an Authentication template) ----
  @UseGuards(JwtGuard) @Post('whatsapp/send-otp') async sendOtp(@Req() req) {
    const u = (await db.query('select whatsapp, wa_verified from users where id=$1', [req.user.id])).rows[0];
    if (u.wa_verified) return { ok: true, verified: true };
    const last = (await db.query('select sent_at from otps where user_id=$1', [req.user.id])).rows[0];
    if (last && Date.now() - new Date(last.sent_at).getTime() < 60000) throw new HttpException('Please wait a minute before asking for another code', 429);
    const code = String(crypto.randomInt(100000, 1000000));
    await db.query(`insert into otps(user_id,code_hash,expires_at,attempts,sent_at) values($1,$2,now()+interval '10 minutes',0,now())
      on conflict (user_id) do update set code_hash=$2, expires_at=now()+interval '10 minutes', attempts=0, sent_at=now()`, [req.user.id, hash(code)]);
    const ok = await waSend({ to: u.whatsapp, type: 'template', template: { name: process.env.WA_OTP_TEMPLATE, language: { code: 'en' }, components: [
      { type: 'body', parameters: [{ type: 'text', text: code }] },
      { type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: code }] }] } });
    if (!ok) throw new HttpException('We could not send the code. Check the WhatsApp number and try again.', 502);
    return { ok: true };
  }
  @UseGuards(JwtGuard) @Post('whatsapp/verify') async verifyOtp(@Req() req, @Body() b) {
    const o = (await db.query('update otps set attempts=attempts+1 where user_id=$1 returning *', [req.user.id])).rows[0];
    if (!o || new Date(o.expires_at).getTime() < Date.now()) throw new BadRequestException('That code has expired. Ask for a new one.');
    if (o.attempts > 5) throw new HttpException('Too many tries. Ask for a new code.', 429);
    const good = Buffer.from(o.code_hash), got = Buffer.from(hash(String(b.code || '').trim()));
    if (good.length !== got.length || !crypto.timingSafeEqual(good, got)) throw new BadRequestException('Wrong code');
    try { await db.query('update users set wa_verified=true where id=$1', [req.user.id]); }
    catch (e) { if (e.code === '23505') throw new ConflictException('This number is already verified on another account'); throw e; }
    await db.query('delete from otps where user_id=$1', [req.user.id]);
    return { ok: true };
  }
}
