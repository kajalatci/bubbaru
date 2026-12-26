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
exports.RevenueCatController = void 0;
const common_1 = require("@nestjs/common");
const lib_1 = require("./lib");
// RevenueCat -> Webhooks: set URL to /billing/revenuecat and the Authorization header to REVENUECAT_WEBHOOK_AUTH.
// The app must call Purchases.logIn(<our user id>) so app_user_id equals users.id.
let RevenueCatController = class RevenueCatController {
    async hook(req, auth) {
        if (auth !== process.env.REVENUECAT_WEBHOOK_AUTH)
            throw new common_1.UnauthorizedException();
        const e = req.body?.event || {};
        if (!/^[0-9a-f-]{36}$/.test(e.app_user_id || ''))
            return { ok: true };
        if (['INITIAL_PURCHASE', 'RENEWAL', 'UNCANCELLATION', 'PRODUCT_CHANGE'].includes(e.type))
            await lib_1.db.query('update users set subscribed=true where id=$1', [e.app_user_id]);
        else if (e.type === 'EXPIRATION')
            await lib_1.db.query('update users set subscribed=false where id=$1', [e.app_user_id]);
        return { ok: true };
    }
};
exports.RevenueCatController = RevenueCatController;
__decorate([
    (0, common_1.Post)('revenuecat'),
    (0, common_1.HttpCode)(200),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Headers)('authorization')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", Promise)
], RevenueCatController.prototype, "hook", null);
exports.RevenueCatController = RevenueCatController = __decorate([
    (0, common_1.Controller)('billing')
], RevenueCatController);
