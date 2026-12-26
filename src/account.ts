import { BadRequestException, Body, Controller, Delete, Param, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { JwtGuard } from './auth';
import { db } from './lib';

const validDate = (s) => !!s && !isNaN(Date.parse(s));

// Required by both app stores: in-app account deletion and blocking of other users.
@UseGuards(JwtGuard) @Controller('account')
export class AccountController {
  @Delete() async remove(@Req() req) { await db.query('delete from users where id=$1', [req.user.id]); return { ok: true }; }

  @Post('block/:id') async block(@Req() req, @Param('id') id: string) {
    if (/^[0-9a-f-]{36}$/.test(id) && id !== req.user.id) await db.query('insert into blocks values($1,$2) on conflict do nothing', [req.user.id, id]);
    return { ok: true };
  }

  // Turn WhatsApp messages on/off (the same as replying STOP / START).
  @Post('whatsapp') async toggle(@Req() req, @Body() b) {
    await db.query('update users set wa_optout=$2 where id=$1', [req.user.id, b.enabled !== true]);
    return { ok: true };
  }

  @Patch('profile') async profile(@Req() req, @Body() b) {
    const u = (await db.query('select * from users where id=$1', [req.user.id])).rows[0];
    const name = b.babyName !== undefined ? String(b.babyName).trim().slice(0, 40) || null : u.baby_name;
    const notes = b.babyNotes !== undefined ? String(b.babyNotes).trim().slice(0, 300) || null : u.baby_notes;
    const dob = b.babyDob !== undefined ? (validDate(b.babyDob) ? b.babyDob : null) : u.baby_dob;
    const due = b.dueDate !== undefined ? (validDate(b.dueDate) ? b.dueDate : null) : u.due_date;
    if (!dob && !due) throw new BadRequestException("Keep either the baby's birth date or your due date");
    if (dob && Date.parse(dob) > Date.now()) throw new BadRequestException("Baby's birth date cannot be in the future");
    let wa = u.whatsapp, verified = u.wa_verified;
    if (b.whatsapp !== undefined) {
      const n = String(b.whatsapp).replace(/\D/g, '');
      if (n.length < 11 || n.length > 15) throw new BadRequestException('Enter the WhatsApp number with country code');
      if (n !== u.whatsapp) { wa = n; verified = false; }
    }
    await db.query('update users set baby_name=$2, baby_notes=$3, baby_dob=$4, due_date=$5, whatsapp=$6, wa_verified=$7 where id=$1', [req.user.id, name, notes, dob, due, wa, verified]);
    return { ok: true };
  }
}
