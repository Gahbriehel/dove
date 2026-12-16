import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { EmailModule } from '../email/email.module';
import { AdminNotificationDigestService } from './admin-notification-digest.service';
import { AdminNotificationsController } from './admin-notifications.controller';
import { AdminNotificationsService } from './admin-notifications.service';

@Module({
  imports: [ConfigModule, EmailModule],
  controllers: [AdminNotificationsController],
  providers: [AdminNotificationsService, AdminNotificationDigestService],
  exports: [AdminNotificationsService, AdminNotificationDigestService],
})
export class AdminNotificationsModule {}
