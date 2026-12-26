import { Controller, ForbiddenException, Get, Headers, Param, Post } from '@nestjs/common';
import * as crypto from 'crypto';
import { db } from './lib';
import { DailyPlan } from './whatsapp';

// Moderation for a small team: call these with the header  x-admin-token: <ADMIN_TOKEN>.
// Stores expect reports to be reviewed quickly (aim for under 24 hours).
function check(t: string) {
  const want = process.env.ADMIN_TOKEN || '';
  if (want.length < 16 || !t || t.length !== want.length || !crypto.timingSafeEqual(Buffer.from(t), Buffer.from(want))) throw new ForbiddenException();
}

@Controller('admin')
export class AdminController {
  constructor(private plan: DailyPlan) {}

  // Send today's WhatsApp message now (it never sends twice on the same day to the same parent). For testing and recovery.
  @Post('run-daily') async runDaily(@Headers('x-admin-token') t: string) { check(t); await this.plan.run(); return { ok: true }; }

  @Get('queue') async queue(@Headers('x-admin-token') t: string) {
    check(t);
    return (await db.query(`select id,user_id,title,body,reports,hidden,created_at from posts where hidden or reports>0 order by created_at desc limit 100`)).rows;
  }
  @Post('posts/:id/approve') async approve(@Headers('x-admin-token') t: string, @Param('id') id: string) {
    check(t); await db.query('update posts set hidden=false, reports=0 where id=$1', [id]); return { ok: true };
  }
  @Post('posts/:id/remove') async remove(@Headers('x-admin-token') t: string, @Param('id') id: string) {
    check(t); await db.query('delete from posts where id=$1', [id]); return { ok: true };
  }
  @Post('users/:id/ban') async ban(@Headers('x-admin-token') t: string, @Param('id') id: string) {
    check(t);
    await db.query('update users set banned=true where id=$1', [id]);
    await db.query('update posts set hidden=true where user_id=$1', [id]);
    await db.query('update comments set hidden=true where user_id=$1', [id]);
    return { ok: true };
  }
}
