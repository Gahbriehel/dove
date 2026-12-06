import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

export class EncouragementSlotDto {
  @ApiProperty({
    description: 'Day of the week (0 = Sunday .. 6 = Saturday)',
    minimum: 0,
    maximum: 6,
    example: 2,
  })
  @IsInt()
  @Min(0)
  @Max(6)
  day: number;

  @ApiPropertyOptional({
    description:
      'FIXED slot: exact time of day in HH:mm (Africa/Lagos). Use either `time`, or `from` + `to`, not both.',
    example: '12:30',
  })
  @ValidateIf((o: EncouragementSlotDto) => !o.from && !o.to)
  @IsString()
  @IsNotEmpty()
  @Matches(TIME_PATTERN, {
    message: 'time must be in HH:mm format (00:00 to 23:59)',
  })
  time?: string;

  @ApiPropertyOptional({
    description:
      'RANDOM slot: start of the window in HH:mm (Africa/Lagos). Requires `to`. A send time inside the window is chosen at random, once per day.',
    example: '09:00',
  })
  @ValidateIf((o: EncouragementSlotDto) => !o.time)
  @IsString()
  @Matches(TIME_PATTERN, {
    message: 'from must be in HH:mm format (00:00 to 23:59)',
  })
  from?: string;

  @ApiPropertyOptional({
    description:
      'RANDOM slot: end of the window in HH:mm (Africa/Lagos). Must be later than `from`.',
    example: '19:00',
  })
  @ValidateIf((o: EncouragementSlotDto) => !o.time)
  @IsString()
  @Matches(TIME_PATTERN, {
    message: 'to must be in HH:mm format (00:00 to 23:59)',
  })
  to?: string;
}

export class UpdateNotificationSettingsDto {
  @ApiPropertyOptional({
    description:
      'Wall-clock time to send scripture notifications on startsOn date (Africa/Lagos)',
    example: '07:00',
    default: '07:00',
  })
  @IsOptional()
  @IsString()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/, {
    message: 'scriptureSendTime must be in HH:mm format (00:00 to 23:59)',
  })
  scriptureSendTime?: string;

  @ApiPropertyOptional({
    description:
      'Scheduled weekday slots for encouragement pushes (max 14). A slot is either fixed (`time`) or random (`from` + `to`)',
    type: [EncouragementSlotDto],
    example: [
      { day: 2, time: '12:30' },
      { day: 5, from: '09:00', to: '19:00' },
    ],
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(14, {
    message: 'At most 14 encouragement slots may be configured',
  })
  @ValidateNested({ each: true })
  @Type(() => EncouragementSlotDto)
  encouragementSlots?: EncouragementSlotDto[];
}
