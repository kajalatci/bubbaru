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
exports.CommunityController = void 0;
const common_1 = require("@nestjs/common");
const jwt = __importStar(require("jsonwebtoken"));
const auth_1 = require("./auth");
const lib_1 = require("./lib");
// Posts that look like medicine dosing are held for admin review instead of shown publicly.
const DOSING = /\b\d+(\.\d+)?\s?(mg|ml|mcg|drops?|tablets?)\b/i;
const PREVIEW_POSTS = 5; // visitors and non-subscribers see only this many posts...
const PREVIEW_CHARS = 120; // ...and only the start of each message
// Optional login: readers may be anonymous.
const viewer = (req) => { try {
    return jwt.verify((req.headers.authorization || '').replace('Bearer ', ''), process.env.JWT_SECRET).id;
}
catch {
    return null;
} };
const visible = (col, p) => `($${p}::uuid is null or ${col} not in (select blocked from blocks where blocker=$${p}))`;
const isSubscribed = async (id) => !!id && !!(await lib_1.db.query('select 1 from users where id=$1 and subscribed and not banned', [id])).rowCount;
const UUID = /^[0-9a-f-]{36}$/;
const needSub = async (id) => { if (!(await isSubscribed(id)))
    throw new common_1.ForbiddenException('Subscribe to join the community.'); };
let CommunityController = class CommunityController {
    async groups() { return (await lib_1.db.query('select slug,name from groups order by id')).rows; }
    async list(req, group) {
        const me = viewer(req);
        const sub = await isSubscribed(me);
        const rows = (await lib_1.db.query(`select p.id,p.user_id as author,p.title,p.body,p.created_at,(select count(*) from comments c where c.post_id=p.id and not c.hidden)::int as comments
      from posts p where not p.hidden and ${visible('p.user_id', '1')} and ($2::text is null or p.group_id=(select id from groups where slug=$2))
      order by p.created_at desc limit $3`, [me, group || null, sub ? 50 : PREVIEW_POSTS])).rows;
        if (sub)
            return { locked: false, posts: rows };
        // Preview only: start of the message, no author ids, no comment counts.
        return { locked: true, posts: rows.map((r) => ({ id: r.id, title: r.title, created_at: r.created_at,
                body: r.body.length > PREVIEW_CHARS ? r.body.slice(0, PREVIEW_CHARS) + '…' : r.body })) };
    }
    async one(req, id) {
        const me = viewer(req);
        await needSub(me);
        if (!UUID.test(id))
            throw new common_1.NotFoundException();
        const p = (await lib_1.db.query('select id,user_id as author,title,body,created_at from posts where id=$1 and not hidden', [id])).rows[0];
        if (!p)
            throw new common_1.NotFoundException();
        p.comments = (await lib_1.db.query(`select id,user_id as author,body,created_at from comments where post_id=$1 and not hidden and ${visible('user_id', '2')} order by created_at`, [id, me])).rows;
        return p;
    }
    async create(req, b) {
        await needSub(req.user.id);
        const title = String(b.title || '').trim(), text = String(b.body || '').trim();
        if (!title || !text || title.length > 120 || text.length > 2000)
            throw new common_1.BadRequestException('Add a title (up to 120 characters) and a message (up to 2000 characters)');
        const held = DOSING.test(`${title} ${text}`);
        const slug = b.group || await (0, lib_1.classify)(`${title}\n${text}`); // AI sorts the post into a group
        await lib_1.db.query('insert into posts(user_id,title,body,hidden,group_id) values($1,$2,$3,$4,(select id from groups where slug=$5))', [req.user.id, title, text, held, slug]);
        return { ok: true, message: held ? 'Posts mentioning medicine doses are reviewed by our team before appearing.' : 'Posted' };
    }
    async comment(req, id, b) {
        await needSub(req.user.id);
        if (!UUID.test(id))
            throw new common_1.NotFoundException();
        const text = String(b.body || '').trim();
        if (!text || text.length > 1000)
            throw new common_1.BadRequestException('Write a comment of up to 1000 characters');
        await lib_1.db.query('insert into comments(post_id,user_id,body,hidden) values($1,$2,$3,$4)', [id, req.user.id, text, DOSING.test(text)]);
        return { ok: true };
    }
    async report(req, id) {
        await needSub(req.user.id);
        if (!UUID.test(id))
            throw new common_1.NotFoundException();
        // one report per parent per post; three different parents hide it until a moderator looks
        const fresh = await lib_1.db.query('insert into post_reports(post_id,user_id) values($1,$2) on conflict do nothing returning 1', [id, req.user.id]).catch(() => null);
        if (fresh?.rowCount)
            await lib_1.db.query('update posts set reports=reports+1, hidden = hidden or reports+1>=3 where id=$1', [id]);
        return { ok: true };
    }
};
exports.CommunityController = CommunityController;
__decorate([
    (0, common_1.Get)('groups'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], CommunityController.prototype, "groups", null);
__decorate([
    (0, common_1.Get)('posts'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Query)('group')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", Promise)
], CommunityController.prototype, "list", null);
__decorate([
    (0, common_1.Get)('posts/:id'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Param)('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", Promise)
], CommunityController.prototype, "one", null);
__decorate([
    (0, common_1.UseGuards)(auth_1.JwtGuard),
    (0, common_1.Post)('posts'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", Promise)
], CommunityController.prototype, "create", null);
__decorate([
    (0, common_1.UseGuards)(auth_1.JwtGuard),
    (0, common_1.Post)('posts/:id/comments'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Param)('id')),
    __param(2, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, Object]),
    __metadata("design:returntype", Promise)
], CommunityController.prototype, "comment", null);
__decorate([
    (0, common_1.UseGuards)(auth_1.JwtGuard),
    (0, common_1.Post)('posts/:id/report'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Param)('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", Promise)
], CommunityController.prototype, "report", null);
exports.CommunityController = CommunityController = __decorate([
    (0, common_1.Controller)('community')
], CommunityController);
