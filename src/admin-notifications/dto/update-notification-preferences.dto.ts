import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean } from 'class-validator';

export class UpdateNotificationPreferencesDto {
  @ApiProperty({
    description:
      'Receive the daily email when you have unread notifications. In-app notifications are not affected.',
    example: false,
  })
  @IsBoolean()
  digestEmailEnabled: boolean;
}
