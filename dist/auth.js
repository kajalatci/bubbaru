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
exports.AuthController = exports.JwtGuard = void 0;
const common_1 = require("@nestjs/common");
const bcrypt = __importStar(require("bcryptjs"));
const crypto = __importStar(require("crypto"));
const jwt = __importStar(require("jsonwebtoken"));
const lib_1 = require("./lib");
let JwtGuard = class JwtGuard {
    async canActivate(c) {
        const r = c.switchToHttp().getRequest();
        try {
            r.user = jwt.verify((r.headers.authorization || '').replace('Bearer ', ''), process.env.JWT_SECRET);
        }
        catch {
            throw new common_1.UnauthorizedException();
        }
        // deleted accounts must not keep working with an old token
        if (!(await lib_1.db.query('select 1 from users where id=$1', [r.user.id])).rowCount)
            throw new common_1.UnauthorizedException();
        return true;
    }
};
exports.JwtGuard = JwtGuard;
exports.JwtGuard = JwtGuard = __decorate([
    (0, common_1.Injectable)()
], JwtGuard);
const token = (u) => jwt.sign({ id: u.id, email: u.email }, process.env.JWT_SECRET, { expiresIn: '30d' });
const validDate = (s) => !!s && !isNaN(Date.parse(s));
const hash = (code) => crypto.createHash('sha256').update(code + process.env.JWT_SECRET).digest('hex');
let AuthController = class AuthController {
    // whatsapp must include country code, e.g. 919876543210
    async register(b) {
        const wa = String(b.whatsapp || '').replace(/\D/g, '');
        if (!/^\S+@\S+\.\S+$/.test(b.email || '') || (b.password || '').length < 8 || wa.length < 11 || wa.length > 15)
            throw new common_1.BadRequestException('Check your email, a password of 8+ characters, and your WhatsApp number with country code');
        if (!validDate(b.babyDob) && !validDate(b.dueDate))
            throw new common_1.BadRequestException("Enter the baby's birth date or your due date");
        if (validDate(b.babyDob) && Date.parse(b.babyDob) > Date.now())
            throw new common_1.BadRequestException("Baby's birth date cannot be in the future");
        if (b.consent !== true)
            throw new common_1.BadRequestException('Please agree to the Terms, Privacy Policy and WhatsApp messages to continue');
        try {
            const { rows } = await lib_1.db.query('insert into users(email,password_hash,whatsapp,baby_dob,due_date,wa_consent_at) values($1,$2,$3,$4,$5,now()) returning id,email', [b.email.toLowerCase(), await bcrypt.hash(b.password, 10), wa, validDate(b.babyDob) ? b.babyDob : null, validDate(b.dueDate) ? b.dueDate : null]);
            (0, lib_1.sendMail)(b.email, 'Welcome to Bubbaroo 🌱', '<p>Welcome! Subscribe in the app to unlock the full community and your daily WhatsApp plan.</p>');
            return { token: token(rows[0]) };
        }
        catch (e) {
            if (e.code === '23505')
                throw new common_1.ConflictException('This email is already registered');
            throw e;
        }
    }
    async login(b) {
        const { rows } = await lib_1.db.query('select * from users where email=$1', [(b.email || '').toLowerCase()]);
        if (!rows[0] || !(await bcrypt.compare(b.password || '', rows[0].password_hash)))
            throw new common_1.UnauthorizedException('Wrong email or password');
        return { token: token(rows[0]) };
    }
    async me(req) {
        return (await lib_1.db.query(`select id,email,whatsapp,wa_verified,wa_optout,baby_dob,due_date,baby_name,baby_notes,subscribed from users where id=$1`, [req.user.id])).rows[0];
    }
    // ---- Prove the parent owns the WhatsApp number (one-time code sent as an Authentication template) ----
    async sendOtp(req) {
        const u = (await lib_1.db.query('select whatsapp, wa_verified from users where id=$1', [req.user.id])).rows[0];
        if (u.wa_verified)
            return { ok: true, verified: true };
        const last = (await lib_1.db.query('select sent_at from otps where user_id=$1', [req.user.id])).rows[0];
        if (last && Date.now() - new Date(last.sent_at).getTime() < 60000)
            throw new common_1.HttpException('Please wait a minute before asking for another code', 429);
        const code = String(crypto.randomInt(100000, 1000000));
        await lib_1.db.query(`insert into otps(user_id,code_hash,expires_at,attempts,sent_at) values($1,$2,now()+interval '10 minutes',0,now())
      on conflict (user_id) do update set code_hash=$2, expires_at=now()+interval '10 minutes', attempts=0, sent_at=now()`, [req.user.id, hash(code)]);
        const ok = await (0, lib_1.waSend)({ to: u.whatsapp, type: 'template', template: { name: process.env.WA_OTP_TEMPLATE, language: { code: 'en' }, components: [
                    { type: 'body', parameters: [{ type: 'text', text: code }] },
                    { type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: code }] }
                ] } });
        if (!ok)
            throw new common_1.HttpException('We could not send the code. Check the WhatsApp number and try again.', 502);
        return { ok: true };
    }
    async verifyOtp(req, b) {
        const o = (await lib_1.db.query('update otps set attempts=attempts+1 where user_id=$1 returning *', [req.user.id])).rows[0];
        if (!o || new Date(o.expires_at).getTime() < Date.now())
            throw new common_1.BadRequestException('That code has expired. Ask for a new one.');
        if (o.attempts > 5)
            throw new common_1.HttpException('Too many tries. Ask for a new code.', 429);
        const good = Buffer.from(o.code_hash), got = Buffer.from(hash(String(b.code || '').trim()));
        if (good.length !== got.length || !crypto.timingSafeEqual(good, got))
            throw new common_1.BadRequestException('Wrong code');
        try {
            await lib_1.db.query('update users set wa_verified=true where id=$1', [req.user.id]);
        }
        catch (e) {
            if (e.code === '23505')
                throw new common_1.ConflictException('This number is already verified on another account');
            throw e;
        }
        await lib_1.db.query('delete from otps where user_id=$1', [req.user.id]);
        return { ok: true };
    }
};
exports.AuthController = AuthController;
__decorate([
    (0, common_1.Post)('register'),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], AuthController.prototype, "register", null);
__decorate([
    (0, common_1.Post)('login'),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], AuthController.prototype, "login", null);
__decorate([
    (0, common_1.UseGuards)(JwtGuard),
    (0, common_1.Get)('me'),
    __param(0, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], AuthController.prototype, "me", null);
__decorate([
    (0, common_1.UseGuards)(JwtGuard),
    (0, common_1.Post)('whatsapp/send-otp'),
    __param(0, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], AuthController.prototype, "sendOtp", null);
__decorate([
    (0, common_1.UseGuards)(JwtGuard),
    (0, common_1.Post)('whatsapp/verify'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", Promise)
], AuthController.prototype, "verifyOtp", null);
exports.AuthController = AuthController = __decorate([
    (0, common_1.Controller)('auth')
], AuthController);
