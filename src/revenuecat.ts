import { Controller, Headers, HttpCode, Post, Req, UnauthorizedException } from '@nestjs/common';
import { db } from './lib';

// RevenueCat -> Webhooks: set URL to /billing/revenuecat and the Authorization header to REVENUECAT_WEBHOOK_AUTH.
// The app must call Purchases.logIn(<our user id>) so app_user_id equals users.id.
@Controller('billing')
export class RevenueCatController {
  @Post('revenuecat') @HttpCode(200) async hook(@Req() req, @Headers('authorization') auth: string) {
    if (auth !== process.env.REVENUECAT_WEBHOOK_AUTH) throw new UnauthorizedException();
    const e = req.body?.event || {};
    if (!/^[0-9a-f-]{36}$/.test(e.app_user_id || '')) return { ok: true };
    if (['INITIAL_PURCHASE', 'RENEWAL', 'UNCANCELLATION', 'PRODUCT_CHANGE'].includes(e.type)) await db.query('update users set subscribed=true where id=$1', [e.app_user_id]);
    else if (e.type === 'EXPIRATION') await db.query('update users set subscribed=false where id=$1', [e.app_user_id]);
    return { ok: true };
  }
}
