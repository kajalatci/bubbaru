import { BadRequestException, Body, Controller, ForbiddenException, Get, NotFoundException, Param, Post, Query, Req, UseGuards } from '@nestjs/common';
import * as jwt from 'jsonwebtoken';
import { JwtGuard } from './auth';
import { classify, db } from './lib';

// Posts that look like medicine dosing are held for admin review instead of shown publicly.
const DOSING = /\b\d+(\.\d+)?\s?(mg|ml|mcg|drops?|tablets?)\b/i;
const PREVIEW_POSTS = 5;   // visitors and non-subscribers see only this many posts...
const PREVIEW_CHARS = 120; // ...and only the start of each message
// Optional login: readers may be anonymous.
const viewer = (req): string | null => { try { return (jwt.verify((req.headers.authorization || '').replace('Bearer ', ''), process.env.JWT_SECRET) as any).id; } catch { return null; } };
const visible = (col: string, p: string) => `($${p}::uuid is null or ${col} not in (select blocked from blocks where blocker=$${p}))`;
const isSubscribed = async (id: string | null) => !!id && !!(await db.query('select 1 from users where id=$1 and subscribed and not banned', [id])).rowCount;
const UUID = /^[0-9a-f-]{36}$/;
const needSub = async (id: string | null) => { if (!(await isSubscribed(id))) throw new ForbiddenException('Subscribe to join the community.'); };

@Controller('community')
export class CommunityController {
  @Get('groups') async groups() { return (await db.query('select slug,name from groups order by id')).rows; }

  @Get('posts') async list(@Req() req, @Query('group') group?: string) {
    const me = viewer(req); const sub = await isSubscribed(me);
    const rows = (await db.query(`select p.id,p.user_id as author,p.title,p.body,p.created_at,(select count(*) from comments c where c.post_id=p.id and not c.hidden)::int as comments
      from posts p where not p.hidden and ${visible('p.user_id', '1')} and ($2::text is null or p.group_id=(select id from groups where slug=$2))
      order by p.created_at desc limit $3`, [me, group || null, sub ? 50 : PREVIEW_POSTS])).rows;
    if (sub) return { locked: false, posts: rows };
    // Preview only: start of the message, no author ids, no comment counts.
    return { locked: true, posts: rows.map((r) => ({ id: r.id, title: r.title, created_at: r.created_at,
      body: r.body.length > PREVIEW_CHARS ? r.body.slice(0, PREVIEW_CHARS) + '…' : r.body })) };
  }

  @Get('posts/:id') async one(@Req() req, @Param('id') id: string) {
    const me = viewer(req); await needSub(me);
    if (!UUID.test(id)) throw new NotFoundException();
    const p = (await db.query('select id,user_id as author,title,body,created_at from posts where id=$1 and not hidden', [id])).rows[0];
    if (!p) throw new NotFoundException();
    p.comments = (await db.query(`select id,user_id as author,body,created_at from comments where post_id=$1 and not hidden and ${visible('user_id', '2')} order by created_at`, [id, me])).rows;
    return p;
  }

  @UseGuards(JwtGuard) @Post('posts') async create(@Req() req, @Body() b) {
    await needSub(req.user.id);
    const title = String(b.title || '').trim(), text = String(b.body || '').trim();
    if (!title || !text || title.length > 120 || text.length > 2000) throw new BadRequestException('Add a title (up to 120 characters) and a message (up to 2000 characters)');
    const held = DOSING.test(`${title} ${text}`);
    const slug = b.group || await classify(`${title}\n${text}`); // AI sorts the post into a group
    await db.query('insert into posts(user_id,title,body,hidden,group_id) values($1,$2,$3,$4,(select id from groups where slug=$5))', [req.user.id, title, text, held, slug]);
    return { ok: true, message: held ? 'Posts mentioning medicine doses are reviewed by our team before appearing.' : 'Posted' };
  }
  @UseGuards(JwtGuard) @Post('posts/:id/comments') async comment(@Req() req, @Param('id') id: string, @Body() b) {
    await needSub(req.user.id);
    if (!UUID.test(id)) throw new NotFoundException();
    const text = String(b.body || '').trim();
    if (!text || text.length > 1000) throw new BadRequestException('Write a comment of up to 1000 characters');
    await db.query('insert into comments(post_id,user_id,body,hidden) values($1,$2,$3,$4)', [id, req.user.id, text, DOSING.test(text)]);
    return { ok: true };
  }
  @UseGuards(JwtGuard) @Post('posts/:id/report') async report(@Req() req, @Param('id') id: string) {
    await needSub(req.user.id);
    if (!UUID.test(id)) throw new NotFoundException();
    // one report per parent per post; three different parents hide it until a moderator looks
    const fresh = await db.query('insert into post_reports(post_id,user_id) values($1,$2) on conflict do nothing returning 1', [id, req.user.id]).catch(() => null);
    if (fresh?.rowCount) await db.query('update posts set reports=reports+1, hidden = hidden or reports+1>=3 where id=$1', [id]);
    return { ok: true };
  }
}
