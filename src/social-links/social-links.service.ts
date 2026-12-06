import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import type { ActiveUserData } from '../common/decorators/current-user.decorator';
import { PrismaService } from '../prisma/prisma.service';
import { PushTickService } from '../push/push-tick.service';
import {
  CreateSocialLinkDto,
  SocialPlatform,
  UpdateSocialLinkDto,
} from './dto/social-link.dto';

const PLATFORM_LABELS: Record<SocialPlatform, string> = {
  instagram: 'Instagram',
  youtube: 'YouTube',
  facebook: 'Facebook',
  tiktok: 'TikTok',
  whatsapp: 'WhatsApp',
  x: 'X',
};

@Injectable()
export class SocialLinksService {
  private readonly logger = new Logger(SocialLinksService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly pushTickService: PushTickService,
  ) {}

  /** Public: the church's links, in display order. */
  async findAll(churchIdQuery?: string, user?: ActiveUserData) {
    const churchId =
      churchIdQuery ||
      user?.churchId ||
      (await this.prisma.getDefaultChurchId());

    return this.prisma.socialLink.findMany({
      where: { churchId },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      select: { id: true, platform: true, url: true, handle: true },
    });
  }

  async create(churchId: string, dto: CreateSocialLinkDto) {
    const existing = await this.prisma.socialLink.findUnique({
      where: { churchId_platform: { churchId, platform: dto.platform } },
    });
    if (existing) {
      throw new ConflictException(
        `A ${PLATFORM_LABELS[dto.platform]} link already exists. Edit it instead.`,
      );
    }

    const last = await this.prisma.socialLink.findFirst({
      where: { churchId },
      orderBy: { sortOrder: 'desc' },
      select: { sortOrder: true },
    });

    const link = await this.prisma.socialLink.create({
      data: {
        churchId,
        platform: dto.platform,
        url: dto.url.trim(),
        handle: dto.handle?.trim() || null,
        sortOrder: (last?.sortOrder ?? -1) + 1,
      },
    });

    if (dto.notify) {
      await this.announce(link.id, churchId, dto.platform);
    }

    return link;
  }

  async update(id: string, churchId: string, dto: UpdateSocialLinkDto) {
    await this.findOne(id, churchId);
    return this.prisma.socialLink.update({
      where: { id },
      data: {
        url: dto.url?.trim(),
        handle:
          dto.handle !== undefined ? dto.handle?.trim() || null : undefined,
      },
    });
  }

  async remove(id: string, churchId: string) {
    await this.findOne(id, churchId);
    await this.prisma.socialLink.delete({ where: { id } });
    return { message: 'Social link deleted successfully' };
  }

  private async findOne(id: string, churchId: string) {
    const link = await this.prisma.socialLink.findUnique({ where: { id } });
    if (!link || link.churchId !== churchId) {
      throw new NotFoundException('Social link not found');
    }
    return link;
  }

  /** A failed announcement must never fail the save, so errors are only logged. */
  private async announce(
    id: string,
    churchId: string,
    platform: SocialPlatform,
  ) {
    try {
      await this.pushTickService.announce({
        churchId,
        key: `social-link:${id}`,
        topic: 'encouragement',
        title: `We're on ${PLATFORM_LABELS[platform]}`,
        body: 'Follow us for updates and moments from our church family. Tap to find us.',
        url: '/#socials',
        tag: 'social-link',
      });
    } catch (err) {
      this.logger.error(`Failed to announce social link ${id}`, err);
    }
  }
}
