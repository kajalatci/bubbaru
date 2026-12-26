import { Controller, Get, Req } from '@nestjs/common';
import * as jwt from 'jsonwebtoken';
import { ageMonths, db } from './lib';

const BABY = [[3, 'baby-0-3'], [6, 'baby-4-6'], [12, 'baby-7-12'], [24, 'baby-13-24']] as const;

@Controller('journey')
export class JourneyController {
  @Get() async stages(@Req() req) {
    const draftsOk = process.env.SHOW_DRAFTS === 'true';
    const rows = (await db.query('select stage_key,stage_title,stage_order,heading,body from journey where reviewed or $1 order by stage_order,id', [draftsOk])).rows;
    const stages: any[] = [];
    for (const r of rows) {
      let st = stages.find((s) => s.key === r.stage_key);
      if (!st) stages.push(st = { key: r.stage_key, title: r.stage_title, items: [] });
      st.items.push({ heading: r.heading, body: r.body });
    }
    let current: string | null = null;
    try {
      const id = (jwt.verify((req.headers.authorization || '').replace('Bearer ', ''), process.env.JWT_SECRET) as any).id;
      const u = (await db.query('select baby_dob,due_date from users where id=$1', [id])).rows[0];
      if (u?.baby_dob) { const m = ageMonths(u.baby_dob); current = (BABY.find(([max]) => m <= max) || BABY[BABY.length - 1])[1]; }
      else if (u?.due_date) { const wk = 40 - Math.ceil((new Date(u.due_date).getTime() - Date.now()) / 604800000); current = wk <= 13 ? 'preg-t1' : wk <= 27 ? 'preg-t2' : 'preg-t3'; }
    } catch {}
    return { current, stages };
  }
}
