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
exports.JourneyController = void 0;
const common_1 = require("@nestjs/common");
const jwt = __importStar(require("jsonwebtoken"));
const lib_1 = require("./lib");
const BABY = [[3, 'baby-0-3'], [6, 'baby-4-6'], [12, 'baby-7-12'], [24, 'baby-13-24']];
let JourneyController = class JourneyController {
    async stages(req) {
        const draftsOk = process.env.SHOW_DRAFTS === 'true';
        const rows = (await lib_1.db.query('select stage_key,stage_title,stage_order,heading,body from journey where reviewed or $1 order by stage_order,id', [draftsOk])).rows;
        const stages = [];
        for (const r of rows) {
            let st = stages.find((s) => s.key === r.stage_key);
            if (!st)
                stages.push(st = { key: r.stage_key, title: r.stage_title, items: [] });
            st.items.push({ heading: r.heading, body: r.body });
        }
        let current = null;
        try {
            const id = jwt.verify((req.headers.authorization || '').replace('Bearer ', ''), process.env.JWT_SECRET).id;
            const u = (await lib_1.db.query('select baby_dob,due_date from users where id=$1', [id])).rows[0];
            if (u?.baby_dob) {
                const m = (0, lib_1.ageMonths)(u.baby_dob);
                current = (BABY.find(([max]) => m <= max) || BABY[BABY.length - 1])[1];
            }
            else if (u?.due_date) {
                const wk = 40 - Math.ceil((new Date(u.due_date).getTime() - Date.now()) / 604800000);
                current = wk <= 13 ? 'preg-t1' : wk <= 27 ? 'preg-t2' : 'preg-t3';
            }
        }
        catch { }
        return { current, stages };
    }
};
exports.JourneyController = JourneyController;
__decorate([
    (0, common_1.Get)(),
    __param(0, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], JourneyController.prototype, "stages", null);
exports.JourneyController = JourneyController = __decorate([
    (0, common_1.Controller)('journey')
], JourneyController);
