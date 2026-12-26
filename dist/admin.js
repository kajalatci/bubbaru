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
exports.AdminController = void 0;
const common_1 = require("@nestjs/common");
const crypto = __importStar(require("crypto"));
const lib_1 = require("./lib");
const whatsapp_1 = require("./whatsapp");
// Moderation for a small team: call these with the header  x-admin-token: <ADMIN_TOKEN>.
// Stores expect reports to be reviewed quickly (aim for under 24 hours).
function check(t) {
    const want = process.env.ADMIN_TOKEN || '';
    if (want.length < 16 || !t || t.length !== want.length || !crypto.timingSafeEqual(Buffer.from(t), Buffer.from(want)))
        throw new common_1.ForbiddenException();
}
let AdminController = class AdminController {
    constructor(plan) {
        this.plan = plan;
    }
    // Send today's WhatsApp message now (it never sends twice on the same day to the same parent). For testing and recovery.
    async runDaily(t) { check(t); await this.plan.run(); return { ok: true }; }
    async queue(t) {
        check(t);
        return (await lib_1.db.query(`select id,user_id,title,body,reports,hidden,created_at from posts where hidden or reports>0 order by created_at desc limit 100`)).rows;
    }
    async approve(t, id) {
        check(t);
        await lib_1.db.query('update posts set hidden=false, reports=0 where id=$1', [id]);
        return { ok: true };
    }
    async remove(t, id) {
        check(t);
        await lib_1.db.query('delete from posts where id=$1', [id]);
        return { ok: true };
    }
    async ban(t, id) {
        check(t);
        await lib_1.db.query('update users set banned=true where id=$1', [id]);
        await lib_1.db.query('update posts set hidden=true where user_id=$1', [id]);
        await lib_1.db.query('update comments set hidden=true where user_id=$1', [id]);
        return { ok: true };
    }
};
exports.AdminController = AdminController;
__decorate([
    (0, common_1.Post)('run-daily'),
    __param(0, (0, common_1.Headers)('x-admin-token')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "runDaily", null);
__decorate([
    (0, common_1.Get)('queue'),
    __param(0, (0, common_1.Headers)('x-admin-token')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "queue", null);
__decorate([
    (0, common_1.Post)('posts/:id/approve'),
    __param(0, (0, common_1.Headers)('x-admin-token')),
    __param(1, (0, common_1.Param)('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, String]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "approve", null);
__decorate([
    (0, common_1.Post)('posts/:id/remove'),
    __param(0, (0, common_1.Headers)('x-admin-token')),
    __param(1, (0, common_1.Param)('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, String]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "remove", null);
__decorate([
    (0, common_1.Post)('users/:id/ban'),
    __param(0, (0, common_1.Headers)('x-admin-token')),
    __param(1, (0, common_1.Param)('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, String]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "ban", null);
exports.AdminController = AdminController = __decorate([
    (0, common_1.Controller)('admin'),
    __metadata("design:paramtypes", [whatsapp_1.DailyPlan])
], AdminController);
