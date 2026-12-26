"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AccountController = void 0;
const common_1 = require("@nestjs/common");
const auth_1 = require("./auth");
const lib_1 = require("./lib");
const validDate = (s) => !!s && !isNaN(Date.parse(s));
// Required by both app stores: in-app account deletion and blocking of other users.
let AccountController = class AccountController {
    async remove(req) { await lib_1.db.query('delete from users where id=$1', [req.user.id]); return { ok: true }; }
    async block(req, id) {
        if (/^[0-9a-f-]{36}$/.test(id) && id !== req.user.id)
            await lib_1.db.query('insert into blocks values($1,$2) on conflict do nothing', [req.user.id, id]);
        return { ok: true };
    }
    // Turn WhatsApp messages on/off (the same as replying STOP / START).
    async toggle(req, b) {
        await lib_1.db.query('update users set wa_optout=$2 where id=$1', [req.user.id, b.enabled !== true]);
        return { ok: true };
    }
    async profile(req, b) {
        const u = (await lib_1.db.query('select * from users where id=$1', [req.user.id])).rows[0];
        const name = b.babyName !== undefined ? String(b.babyName).trim().slice(0, 40) || null : u.baby_name;
        const notes = b.babyNotes !== undefined ? String(b.babyNotes).trim().slice(0, 300) || null : u.baby_notes;
        const dob = b.babyDob !== undefined ? (validDate(b.babyDob) ? b.babyDob : null) : u.baby_dob;
        const due = b.dueDate !== undefined ? (validDate(b.dueDate) ? b.dueDate : null) : u.due_date;
        if (!dob && !due)
            throw new common_1.BadRequestException("Keep either the baby's birth date or your due date");
        if (dob && Date.parse(dob) > Date.now())
            throw new common_1.BadRequestException("Baby's birth date cannot be in the future");
        let wa = u.whatsapp, verified = u.wa_verified;
        if (b.whatsapp !== undefined) {
            const n = String(b.whatsapp).replace(/\D/g, '');
            if (n.length < 11 || n.length > 15)
                throw new common_1.BadRequestException('Enter the WhatsApp number with country code');
            if (n !== u.whatsapp) {
                wa = n;
                verified = false;
            }
        }
        await lib_1.db.query('update users set baby_name=$2, baby_notes=$3, baby_dob=$4, due_date=$5, whatsapp=$6, wa_verified=$7 where id=$1', [req.user.id, name, notes, dob, due, wa, verified]);
        return { ok: true };
    }
};
exports.AccountController = AccountController;
__decorate([
    (0, common_1.Delete)(),
    __param(0, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], AccountController.prototype, "remove", null);
__decorate([
    (0, common_1.Post)('block/:id'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Param)('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", Promise)
], AccountController.prototype, "block", null);
__decorate([
    (0, common_1.Post)('whatsapp'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", Promise)
], AccountController.prototype, "toggle", null);
__decorate([
    (0, common_1.Patch)('profile'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", Promise)
], AccountController.prototype, "profile", null);
exports.AccountController = AccountController = __decorate([
    (0, common_1.UseGuards)(auth_1.JwtGuard),
    (0, common_1.Controller)('account')
], AccountController);
