import { ConflictException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service';
import { PushTickService } from '../push/push-tick.service';
import { SocialLinksService } from './social-links.service';

describe('SocialLinksService', () => {
  let service: SocialLinksService;
  let prismaMock: {
    getDefaultChurchId: jest.Mock;
    socialLink: {
      findMany: jest.Mock;
      findUnique: jest.Mock;
      findFirst: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
      delete: jest.Mock;
    };
  };
  let tickMock: { announce: jest.Mock };

  beforeEach(async () => {
    prismaMock = {
      getDefaultChurchId: jest.fn().mockResolvedValue('church-1'),
      socialLink: {
        findMany: jest.fn().mockResolvedValue([]),
        findUnique: jest.fn().mockResolvedValue(null),
        findFirst: jest.fn().mockResolvedValue({ sortOrder: 2 }),
        create: jest
          .fn()
          .mockImplementation(
            ({ data }: { data: Record<string, unknown> }) => ({
              id: 'link-1',
              ...data,
            }),
          ),
        update: jest.fn().mockResolvedValue({}),
        delete: jest.fn().mockResolvedValue({}),
      },
    };
    tickMock = { announce: jest.fn().mockResolvedValue(true) };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SocialLinksService,
        { provide: PrismaService, useValue: prismaMock },
        { provide: PushTickService, useValue: tickMock },
      ],
    }).compile();
    service = module.get(SocialLinksService);
  });

  it('lists links for the default church in display order', async () => {
    await service.findAll();
    expect(prismaMock.socialLink.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { churchId: 'church-1' },
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      }),
    );
  });

  it('creates a link at the end of the list without notifying by default', async () => {
    const link = await service.create('church-1', {
      platform: 'instagram',
      url: ' https://instagram.com/abwoghq ',
      handle: ' @abwoghq ',
    });
    expect(link).toMatchObject({
      url: 'https://instagram.com/abwoghq',
      handle: '@abwoghq',
      sortOrder: 3,
    });
    expect(tickMock.announce).not.toHaveBeenCalled();
  });

  it('announces a new link to members when notify is true', async () => {
    await service.create('church-1', {
      platform: 'youtube',
      url: 'https://youtube.com/@abwog',
      notify: true,
    });
    expect(tickMock.announce).toHaveBeenCalledWith(
      expect.objectContaining({
        churchId: 'church-1',
        key: 'social-link:link-1',
        topic: 'encouragement',
        title: "We're on YouTube",
        url: '/#socials',
      }),
    );
  });

  it('still saves the link when the announcement fails', async () => {
    tickMock.announce.mockRejectedValue(new Error('push down'));
    await expect(
      service.create('church-1', {
        platform: 'tiktok',
        url: 'https://tiktok.com/@abwog',
        notify: true,
      }),
    ).resolves.toMatchObject({ id: 'link-1' });
  });

  it('rejects a second link for the same platform', async () => {
    prismaMock.socialLink.findUnique.mockResolvedValue({ id: 'x' });
    await expect(
      service.create('church-1', {
        platform: 'instagram',
        url: 'https://instagram.com/other',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(prismaMock.socialLink.create).not.toHaveBeenCalled();
  });

  it("will not touch another church's link", async () => {
    prismaMock.socialLink.findUnique.mockResolvedValue({
      id: 'l',
      churchId: 'other',
    });
    await expect(service.remove('l', 'church-1')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(
      service.update('l', 'church-1', { url: 'https://x.com/a' }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
