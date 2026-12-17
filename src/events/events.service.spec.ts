import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { EventCategory, EventStatus, RegistrationStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { PushTickService } from '../push/push-tick.service';
import { CreateEventDto } from './dto/create-event.dto';
import { UpdateEventDto } from './dto/update-event.dto';
import { EventsService } from './events.service';

describe('EventsService', () => {
  let service: EventsService;
  let prismaMock: {
    getDefaultChurchId: jest.Mock;
    church: {
      findUnique: jest.Mock;
    };
    event: {
      create: jest.Mock;
      findFirst: jest.Mock;
      findMany: jest.Mock;
      count: jest.Mock;
      update: jest.Mock;
    };
    registration: {
      count: jest.Mock;
    };
  };
  let pushTickMock: { announce: jest.Mock };

  beforeEach(async () => {
    prismaMock = {
      getDefaultChurchId: jest.fn().mockResolvedValue('church-1'),
      church: {
        findUnique: jest.fn(),
      },
      event: {
        create: jest.fn(),
        findFirst: jest.fn(),
        findMany: jest.fn(),
        count: jest.fn(),
        update: jest.fn(),
      },
      registration: {
        count: jest.fn(),
      },
    };

    pushTickMock = { announce: jest.fn().mockResolvedValue(true) };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        EventsService,
        {
          provide: PrismaService,
          useValue: prismaMock,
        },
        { provide: PushTickService, useValue: pushTickMock },
      ],
    }).compile();

    service = module.get<EventsService>(EventsService);
  });

  describe('create', () => {
    it('should create an event with capacity', async () => {
      prismaMock.church.findUnique.mockResolvedValue({ id: 'church-1' });
      prismaMock.event.create.mockResolvedValue({
        id: 'event-1',
        title: 'Youth Conference',
        capacity: 100,
        startDate: new Date('2026-09-01T10:00:00Z'),
        endDate: new Date('2026-09-01T18:00:00Z'),
        churchId: 'church-1',
      });

      const result = await service.create(
        {
          title: 'Youth Conference',
          capacity: 100,
          startDate: '2026-09-01T10:00:00Z',
          endDate: '2026-09-01T18:00:00Z',
        },
        'church-1',
      );

      expect(result.capacity).toEqual(100);
      expect(prismaMock.event.create).toHaveBeenCalledWith({
        data: {
          title: 'Youth Conference',
          capacity: 100,
          startDate: new Date('2026-09-01T10:00:00Z'),
          endDate: new Date('2026-09-01T18:00:00Z'),
          churchId: 'church-1',
        },
      });
    });

    it('should create a non-registration open event with category, highlights, and featured flag', async () => {
      prismaMock.church.findUnique.mockResolvedValue({ id: 'church-1' });
      prismaMock.event.create.mockResolvedValue({
        id: 'event-vigil-1',
        title: 'Night of Wonders',
        category: EventCategory.VIGIL,
        requiresRegistration: false,
        highlights: ['All-Night Worship', 'Deliverance Prayers'],
        isFeatured: true,
        startDate: new Date('2026-10-02T22:00:00Z'),
        endDate: new Date('2026-10-03T05:00:00Z'),
        churchId: 'church-1',
      });

      const result = await service.create(
        {
          title: 'Night of Wonders',
          category: EventCategory.VIGIL,
          requiresRegistration: false,
          highlights: ['All-Night Worship', 'Deliverance Prayers'],
          isFeatured: true,
          startDate: '2026-10-02T22:00:00Z',
          endDate: '2026-10-03T05:00:00Z',
        },
        'church-1',
      );

      expect(result.requiresRegistration).toBe(false);
      expect(result.category).toBe(EventCategory.VIGIL);
      expect(result.isFeatured).toBe(true);
      expect(prismaMock.event.create).toHaveBeenCalledWith({
        data: {
          title: 'Night of Wonders',
          category: EventCategory.VIGIL,
          requiresRegistration: false,
          highlights: ['All-Night Worship', 'Deliverance Prayers'],
          isFeatured: true,
          startDate: new Date('2026-10-02T22:00:00Z'),
          endDate: new Date('2026-10-03T05:00:00Z'),
          churchId: 'church-1',
        },
      });
    });

    it('should create an event with the attendee flier enabled', async () => {
      prismaMock.church.findUnique.mockResolvedValue({ id: 'church-1' });
      prismaMock.event.create.mockResolvedValue({
        id: 'event-flier-1',
        title: 'Harvest Thanksgiving',
        attendeeFlierEnabled: true,
        startDate: new Date('2026-11-01T09:00:00Z'),
        endDate: new Date('2026-11-01T13:00:00Z'),
        churchId: 'church-1',
      });

      const result = await service.create(
        {
          title: 'Harvest Thanksgiving',
          attendeeFlierEnabled: true,
          startDate: '2026-11-01T09:00:00Z',
          endDate: '2026-11-01T13:00:00Z',
        },
        'church-1',
      );

      expect(result.attendeeFlierEnabled).toBe(true);
      expect(prismaMock.event.create).toHaveBeenCalledWith({
        data: {
          title: 'Harvest Thanksgiving',
          attendeeFlierEnabled: true,
          startDate: new Date('2026-11-01T09:00:00Z'),
          endDate: new Date('2026-11-01T13:00:00Z'),
          churchId: 'church-1',
        },
      });
    });

    it('should leave attendeeFlierEnabled to the database default (false) when omitted', async () => {
      prismaMock.church.findUnique.mockResolvedValue({ id: 'church-1' });
      prismaMock.event.create.mockResolvedValue({
        id: 'event-flier-2',
        title: 'Midweek Service',
        attendeeFlierEnabled: false,
        churchId: 'church-1',
      });

      const result = await service.create(
        {
          title: 'Midweek Service',
          startDate: '2026-11-04T17:00:00Z',
          endDate: '2026-11-04T19:00:00Z',
        },
        'church-1',
      );

      expect(result.attendeeFlierEnabled).toBe(false);
      expect(
        (prismaMock.event.create.mock.calls[0] as [{ data: object }])[0].data,
      ).not.toHaveProperty('attendeeFlierEnabled');
    });
  });

  describe('findAll', () => {
    it('should return events formatted with checkedInCount, registeredCount, games, teams without _count', async () => {
      prismaMock.event.findMany.mockResolvedValue([
        {
          id: 'event-1',
          title: 'Worship Night',
          attendeeFlierEnabled: true,
          church: { id: 'church-1', name: 'Grace Church', slug: 'grace' },
          registrations: [
            { status: RegistrationStatus.CHECKED_IN },
            { status: RegistrationStatus.CONFIRMED },
            { status: RegistrationStatus.CHECKED_IN },
          ],
          _count: {
            registrations: 3,
            teams: 2,
            games: 4,
          },
        },
      ]);
      prismaMock.event.count.mockResolvedValue(1);

      const result = await service.findAll({}, 'church-1');

      expect(result.items[0]).toEqual({
        id: 'event-1',
        title: 'Worship Night',
        attendeeFlierEnabled: true,
        church: { id: 'church-1', name: 'Grace Church', slug: 'grace' },
        checkedInCount: 2,
        registeredCount: 3,
        games: 4,
        teams: 2,
      });
      expect(result.items[0]).not.toHaveProperty('_count');
    });

    it('should enforce PUBLISHED status for unauthenticated public callers', async () => {
      prismaMock.event.findMany.mockResolvedValue([]);
      prismaMock.event.count.mockResolvedValue(0);

      await service.findAll({});

      expect(prismaMock.event.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            churchId: 'church-1',
            status: EventStatus.PUBLISHED,
          },
        }),
      );
    });

    it('should return attendeeFlierEnabled on public PUBLISHED listings', async () => {
      prismaMock.event.findMany.mockResolvedValue([
        {
          id: 'event-1',
          status: EventStatus.PUBLISHED,
          attendeeFlierEnabled: true,
          registrations: [],
          _count: { registrations: 0, teams: 0, games: 0 },
        },
        {
          id: 'event-2',
          status: EventStatus.PUBLISHED,
          attendeeFlierEnabled: false,
          registrations: [],
          _count: { registrations: 0, teams: 0, games: 0 },
        },
      ]);
      prismaMock.event.count.mockResolvedValue(2);

      const result = await service.findAll({ status: EventStatus.PUBLISHED });

      expect(result.items.map((e) => e.attendeeFlierEnabled)).toEqual([
        true,
        false,
      ]);
    });

    it('should filter by category, requiresRegistration, and isFeatured', async () => {
      prismaMock.event.findMany.mockResolvedValue([]);
      prismaMock.event.count.mockResolvedValue(0);

      await service.findAll(
        {
          category: EventCategory.VIGIL,
          requiresRegistration: false,
          isFeatured: true,
        },
        'church-1',
      );

      expect(prismaMock.event.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            churchId: 'church-1',
            category: EventCategory.VIGIL,
            requiresRegistration: false,
            isFeatured: true,
          },
        }),
      );
    });
  });

  describe('findOne', () => {
    it('should return single event with checkedInCount and registeredCount without _count', async () => {
      prismaMock.event.findFirst.mockResolvedValue({
        id: 'event-1',
        title: 'Leadership Summit',
        status: EventStatus.PUBLISHED,
        attendeeFlierEnabled: true,
        church: { id: 'church-1', name: 'Grace Church', slug: 'grace' },
        teams: [{ id: 'team-1' }],
        games: [{ id: 'game-1' }],
        registrations: [{ status: RegistrationStatus.CHECKED_IN }],
        _count: {
          registrations: 1,
          teams: 1,
          games: 1,
        },
      });

      const result = await service.findOne('event-1', 'church-1');

      expect(result.checkedInCount).toEqual(1);
      expect(result.registeredCount).toEqual(1);
      expect(result.attendeeFlierEnabled).toBe(true);
      expect(result).not.toHaveProperty('_count');
    });

    it('should throw NotFoundException if public caller requests a DRAFT event', async () => {
      prismaMock.event.findFirst.mockResolvedValue({
        id: 'event-draft',
        title: 'Draft Summit',
        status: EventStatus.DRAFT,
        church: { id: 'church-1', name: 'Grace Church', slug: 'grace' },
        teams: [],
        games: [],
        registrations: [],
      });

      await expect(service.findOne('event-draft')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('update', () => {
    it('should update capacity successfully if capacity >= active registrations', async () => {
      prismaMock.event.findFirst.mockResolvedValue({
        id: 'event-1',
        churchId: 'church-1',
        startDate: new Date('2026-09-01T10:00:00Z'),
        endDate: new Date('2026-09-01T18:00:00Z'),
        capacity: 100,
      });
      prismaMock.registration.count.mockResolvedValue(30);
      prismaMock.event.update.mockResolvedValue({
        id: 'event-1',
        capacity: 50,
      });

      const result = await service.update(
        'event-1',
        { capacity: 50 },
        'church-1',
      );

      expect(result.capacity).toEqual(50);
      expect(prismaMock.registration.count).toHaveBeenCalledWith({
        where: {
          eventId: 'event-1',
          status: { not: RegistrationStatus.CANCELLED },
        },
      });
    });

    it('should throw BadRequestException if new capacity is lower than active registrations', async () => {
      prismaMock.event.findFirst.mockResolvedValue({
        id: 'event-1',
        churchId: 'church-1',
        startDate: new Date('2026-09-01T10:00:00Z'),
        endDate: new Date('2026-09-01T18:00:00Z'),
        capacity: 100,
      });
      prismaMock.registration.count.mockResolvedValue(60);

      await expect(
        service.update('event-1', { capacity: 50 }, 'church-1'),
      ).rejects.toThrow(BadRequestException);
    });

    it('should flip only attendeeFlierEnabled when it is the only field sent', async () => {
      prismaMock.event.findFirst.mockResolvedValue({
        id: 'event-1',
        churchId: 'church-1',
        title: 'Harvest Thanksgiving',
        startDate: new Date('2026-11-01T09:00:00Z'),
        endDate: new Date('2026-11-01T13:00:00Z'),
        attendeeFlierEnabled: false,
      });
      prismaMock.event.update.mockResolvedValue({
        id: 'event-1',
        title: 'Harvest Thanksgiving',
        attendeeFlierEnabled: true,
      });

      const result = await service.update(
        'event-1',
        { attendeeFlierEnabled: true },
        'church-1',
      );

      expect(result.attendeeFlierEnabled).toBe(true);
      expect(prismaMock.event.update).toHaveBeenCalledWith({
        where: { id: 'event-1' },
        data: { attendeeFlierEnabled: true },
      });
      expect(prismaMock.registration.count).not.toHaveBeenCalled();
    });

    it('should leave attendeeFlierEnabled unchanged when updating other fields', async () => {
      prismaMock.event.findFirst.mockResolvedValue({
        id: 'event-1',
        churchId: 'church-1',
        title: 'Harvest Thanksgiving',
        startDate: new Date('2026-11-01T09:00:00Z'),
        endDate: new Date('2026-11-01T13:00:00Z'),
        attendeeFlierEnabled: true,
      });
      prismaMock.event.update.mockResolvedValue({
        id: 'event-1',
        title: 'Harvest Thanksgiving 2026',
        attendeeFlierEnabled: true,
      });

      const result = await service.update(
        'event-1',
        { title: 'Harvest Thanksgiving 2026' },
        'church-1',
      );

      expect(result.attendeeFlierEnabled).toBe(true);
      expect(prismaMock.event.update).toHaveBeenCalledWith({
        where: { id: 'event-1' },
        data: { title: 'Harvest Thanksgiving 2026' },
      });
    });
  });

  describe('new-event announcements', () => {
    const saved = {
      id: 'event-1',
      churchId: 'church-1',
      title: 'Crossover Vigil',
      location: 'Main Auditorium',
      status: EventStatus.PUBLISHED,
      startDate: new Date('2026-12-31T21:00:00Z'),
      endDate: new Date('2027-01-01T03:00:00Z'),
    };
    const dates = {
      startDate: '2026-12-31T21:00:00Z',
      endDate: '2027-01-01T03:00:00Z',
    };

    beforeEach(() => {
      prismaMock.church.findUnique.mockResolvedValue({ id: 'church-1' });
    });

    it('announces when an event is created published with notify', async () => {
      prismaMock.event.create.mockResolvedValue(saved);

      await service.create(
        {
          title: 'Crossover Vigil',
          status: EventStatus.PUBLISHED,
          notify: true,
          ...dates,
        },
        'church-1',
      );

      expect(
        (prismaMock.event.create.mock.calls[0] as [{ data: object }])[0].data,
      ).not.toHaveProperty('notify');
      expect(pushTickMock.announce).toHaveBeenCalledWith({
        churchId: 'church-1',
        key: 'event:event-1',
        topic: 'events',
        title: 'New event: Crossover Vigil',
        body: 'Thu, 31 Dec, 10:00 PM · Main Auditorium. Tap for details.',
        url: '/events/event-1',
        tag: 'event-event-1',
      });
    });

    it('does not announce a draft, or without notify', async () => {
      prismaMock.event.create.mockResolvedValueOnce({
        ...saved,
        status: EventStatus.DRAFT,
      });
      await service.create(
        { title: 'Crossover Vigil', notify: true, ...dates },
        'church-1',
      );

      prismaMock.event.create.mockResolvedValueOnce(saved);
      await service.create(
        { title: 'Crossover Vigil', status: EventStatus.PUBLISHED, ...dates },
        'church-1',
      );

      expect(pushTickMock.announce).not.toHaveBeenCalled();
    });

    it('announces when a draft is published on update', async () => {
      prismaMock.event.findFirst.mockResolvedValue({
        ...saved,
        status: EventStatus.DRAFT,
      });
      prismaMock.event.update.mockResolvedValue(saved);

      await service.update(
        'event-1',
        { status: EventStatus.PUBLISHED, notify: true },
        'church-1',
      );

      expect(
        (prismaMock.event.update.mock.calls[0] as [{ data: object }])[0].data,
      ).not.toHaveProperty('notify');
      expect(pushTickMock.announce).toHaveBeenCalledTimes(1);
    });

    it('does not announce edits to an already-published event', async () => {
      prismaMock.event.findFirst.mockResolvedValue(saved);
      prismaMock.event.update.mockResolvedValue(saved);

      await service.update(
        'event-1',
        { title: 'Crossover Vigil 2026', notify: true },
        'church-1',
      );

      expect(pushTickMock.announce).not.toHaveBeenCalled();
    });

    it('still saves the event when the announcement fails', async () => {
      prismaMock.event.create.mockResolvedValue(saved);
      pushTickMock.announce.mockRejectedValue(new Error('push down'));

      await expect(
        service.create(
          {
            title: 'Crossover Vigil',
            status: EventStatus.PUBLISHED,
            notify: true,
            ...dates,
          },
          'church-1',
        ),
      ).resolves.toEqual(saved);
    });
  });

  describe('attendeeFlierEnabled validation', () => {
    const base = {
      title: 'Harvest Thanksgiving',
      startDate: '2026-11-01T09:00:00Z',
      endDate: '2026-11-01T13:00:00Z',
    };

    it('accepts a boolean on create and update', async () => {
      expect(
        await validate(
          plainToInstance(CreateEventDto, {
            ...base,
            attendeeFlierEnabled: true,
          }),
        ),
      ).toHaveLength(0);
      expect(
        await validate(
          plainToInstance(UpdateEventDto, { attendeeFlierEnabled: false }),
        ),
      ).toHaveLength(0);
    });

    it('rejects a non-boolean value', async () => {
      const errors = await validate(
        plainToInstance(UpdateEventDto, { attendeeFlierEnabled: 'yes' }),
      );
      expect(errors.map((e) => e.property)).toEqual(['attendeeFlierEnabled']);
    });
  });
});
