import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { AuthController, JwtGuard } from './auth';
import { CommunityController } from './community';
import { AccountController } from './account';
import { RevenueCatController } from './revenuecat';
import { JourneyController } from './journey';
import { HealthController, LegalController } from './legal';
import { AdminController } from './admin';
import { WhatsappController, DailyPlan } from './whatsapp';
@Module({ imports: [ScheduleModule.forRoot()],
  controllers: [AuthController, CommunityController, RevenueCatController, AccountController, JourneyController, LegalController, HealthController, AdminController, WhatsappController],
  providers: [JwtGuard, DailyPlan] })
export class AppModule {}
