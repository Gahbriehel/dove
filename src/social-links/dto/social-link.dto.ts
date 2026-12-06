import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  IsUrl,
  MaxLength,
} from 'class-validator';

export const SOCIAL_PLATFORMS = [
  'instagram',
  'youtube',
  'facebook',
  'tiktok',
  'whatsapp',
  'x',
] as const;

export type SocialPlatform = (typeof SOCIAL_PLATFORMS)[number];

export class CreateSocialLinkDto {
  @ApiProperty({ enum: SOCIAL_PLATFORMS, example: 'instagram' })
  @IsIn(SOCIAL_PLATFORMS)
  platform: SocialPlatform;

  @ApiProperty({
    description: 'Public https URL of the page or channel',
    maxLength: 500,
    example: 'https://instagram.com/abwoghq',
  })
  @IsUrl({ protocols: ['https'], require_protocol: true })
  @MaxLength(500)
  url: string;

  @ApiPropertyOptional({
    description: 'Display handle shown to members',
    maxLength: 100,
    example: '@abwoghq',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  handle?: string | null;

  @ApiPropertyOptional({
    description:
      'Send members a push announcing this new link (encouragement topic). Defaults to false.',
    default: false,
  })
  @IsOptional()
  @IsBoolean()
  notify?: boolean;
}

export class UpdateSocialLinkDto {
  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @IsUrl({ protocols: ['https'], require_protocol: true })
  @MaxLength(500)
  url?: string;

  @ApiPropertyOptional({ maxLength: 100, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  handle?: string | null;
}
