import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { LoggerModule } from 'nestjs-pino';
import { ScheduleModule } from '@nestjs/schedule';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import configuration from './config/configuration';
import { validate } from './config/env.validation';
import { PrismaModule } from './prisma/prisma.module';
import { CommonModule } from './common/common.module';
import { UsersModule } from './users/users.module';
import { RolesModule } from './roles/roles.module';
import { AuthModule } from './auth/auth.module';
import { EventsModule } from './events/events.module';
import { PeopleModule } from './people/people.module';
import { TeamsModule } from './teams/teams.module';
import { GamesModule } from './games/games.module';
import { EmailModule } from './email/email.module';
import { RegistrationsModule } from './registrations/registrations.module';
import { AttendanceModule } from './attendance/attendance.module';
import { ScoresModule } from './scores/scores.module';
import { HealthModule } from './health/health.module';
import { DashboardModule } from './dashboard/dashboard.module';
import { SettingsModule } from './settings/settings.module';
import { UploadsModule } from './uploads/uploads.module';
import { ContactModule } from './contact/contact.module';
import { BirthdaysModule } from './birthdays/birthdays.module';
import { DepartmentsModule } from './departments/departments.module';
import { ProfileModule } from './profile/profile.module';
import { CheckInsModule } from './check-ins/check-ins.module';
import { MessageTemplatesModule } from './message-templates/message-templates.module';
import { OutreachModule } from './outreach/outreach.module';
import { GivingAccountsModule } from './giving-accounts/giving-accounts.module';
import { ConfessionsModule } from './confessions/confessions.module';
import { ScripturesModule } from './scriptures/scriptures.module';
import { PushModule } from './push/push.module';
import { SocialLinksModule } from './social-links/social-links.module';
import { AdminNotificationsModule } from './admin-notifications/admin-notifications.module';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard';
import { RolesGuard } from './common/guards/roles.guard';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import {
  serializeRequest,
  serializeResponse,
} from './common/utils/log-serializers.util';
import { LoggingInterceptor } from './common/interceptors/logging.interceptor';
import { TransformInterceptor } from './common/interceptors/transform.interceptor';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [configuration],
      validate,
    }),
    ScheduleModule.forRoot(),
    LoggerModule.forRoot({
      pinoHttp: {
        // Log an allowlist of request fields only. Headers carry bearer
        // secrets and access tokens; params and the URL carry magic-link,
        // QR and unsubscribe tokens.
        serializers: {
          req: serializeRequest,
          res: serializeResponse,
        },
        // Second line of defence in case anything logs a raw request object.
        redact: {
          paths: [
            'req.headers.authorization',
            'req.headers.cookie',
            'req.params',
            'req.query',
            'res.headers["set-cookie"]',
            'headers.authorization',
            'headers.cookie',
          ],
          censor: '[REDACTED]',
        },
        transport:
          process.env.NODE_ENV !== 'production'
            ? {
                target: 'pino-pretty',
                options: { singleLine: true },
              }
            : undefined,
      },
    }),
    PrismaModule,
    CommonModule,
    UsersModule,
    RolesModule,
    AuthModule,
    EventsModule,
    PeopleModule,
    TeamsModule,
    GamesModule,
    EmailModule,
    RegistrationsModule,
    AttendanceModule,
    ScoresModule,
    HealthModule,
    DashboardModule,
    SettingsModule,
    UploadsModule,
    ContactModule,
    BirthdaysModule,
    DepartmentsModule,
    ProfileModule,
    CheckInsModule,
    MessageTemplatesModule,
    OutreachModule,
    GivingAccountsModule,
    ConfessionsModule,
    ScripturesModule,
    PushModule,
    SocialLinksModule,
    AdminNotificationsModule,
  ],
  controllers: [],
  providers: [
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
    {
      provide: APP_GUARD,
      useClass: RolesGuard,
    },
    {
      provide: APP_FILTER,
      useClass: HttpExceptionFilter,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: LoggingInterceptor,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: TransformInterceptor,
    },
  ],
})
export class AppModule {}
