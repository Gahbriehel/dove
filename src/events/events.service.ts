import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { Event, EventStatus, Prisma, RegistrationStatus } from '@prisma/client';
import { type ActiveUserData } from '../common/decorators/current-user.decorator';
import { PrismaService } from '../prisma/prisma.service';
import { PushTickService } from '../push/push-tick.service';
import { CreateEventDto } from './dto/create-event.dto';
import { UpdateEventDto } from './dto/update-event.dto';
import { QueryEventDto } from './dto/query-event.dto';

@Injectable()
export class EventsService {
  private readonly logger = new Logger(EventsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly pushTickService: PushTickService,
  ) {}

  async create(createEventDto: CreateEventDto, userChurchId?: string) {
    const { startDate, endDate, notify, ...rest } = createEventDto;

    const churchId = userChurchId || (await this.prisma.getDefaultChurchId());

    const church = await this.prisma.church.findUnique({
      where: { id: churchId },
    });
    if (!church) {
      throw new NotFoundException(`Church with ID "${churchId}" not found`);
    }

    if (new Date(startDate) >= new Date(endDate)) {
      throw new BadRequestException('startDate must be earlier than endDate');
    }

    const event = await this.prisma.event.create({
      data: {
        ...rest,
        startDate: new Date(startDate),
        endDate: new Date(endDate),
        churchId,
      },
    });

    if (notify && event.status === EventStatus.PUBLISHED) {
      await this.announce(event);
    }

    return event;
  }

  async findAll(
    query: QueryEventDto,
    userOrChurchId?: ActiveUserData | string,
  ) {
    const user =
      typeof userOrChurchId === 'object' ? userOrChurchId : undefined;
    const userChurchId =
      typeof userOrChurchId === 'string' ? userOrChurchId : user?.churchId;

    const {
      churchId: queryChurchId,
      status,
      category,
      requiresRegistration,
      isFeatured,
      search,
      page = 1,
      limit = 10,
    } = query;
    const skip = (page - 1) * limit;

    const targetChurchId =
      queryChurchId || userChurchId || (await this.prisma.getDefaultChurchId());

    const where: Prisma.EventWhereInput = {
      churchId: targetChurchId,
    };

    const hasAdminRole =
      typeof userOrChurchId === 'string' ||
      user?.roles?.some((role) =>
        ['SUPER_ADMIN', 'ADMIN', 'COORDINATOR'].includes(role),
      );

    if (!hasAdminRole) {
      where.status = EventStatus.PUBLISHED;
    } else if (status) {
      where.status = status;
    }

    if (category) {
      where.category = category;
    }

    if (requiresRegistration !== undefined) {
      where.requiresRegistration = requiresRegistration;
    }

    if (isFeatured !== undefined) {
      where.isFeatured = isFeatured;
    }

    if (search) {
      where.OR = [
        { title: { contains: search } },
        { description: { contains: search } },
      ];
    }

    const [items, total] = await Promise.all([
      this.prisma.event.findMany({
        where,
        skip,
        take: limit,
        orderBy: { startDate: 'asc' },
        include: {
          church: {
            select: { id: true, name: true, slug: true },
          },
          registrations: {
            select: { status: true },
          },
          _count: {
            select: { registrations: true, teams: true, games: true },
          },
        },
      }),
      this.prisma.event.count({ where }),
    ]);

    const formattedItems = items.map((item) => {
      const { _count, registrations, ...rest } = item;
      const registeredCount = _count?.registrations ?? 0;
      const checkedInCount = registrations
        ? registrations.filter(
            (r) => r.status === RegistrationStatus.CHECKED_IN,
          ).length
        : 0;
      const games = _count?.games ?? 0;
      const teams = _count?.teams ?? 0;

      return {
        ...rest,
        checkedInCount,
        registeredCount,
        games,
        teams,
      };
    });

    return {
      items: formattedItems,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async findOne(id: string, userOrChurchId?: ActiveUserData | string) {
    const user =
      typeof userOrChurchId === 'object' ? userOrChurchId : undefined;
    const userChurchId =
      typeof userOrChurchId === 'string' ? userOrChurchId : user?.churchId;

    const targetChurchId =
      userChurchId || (await this.prisma.getDefaultChurchId());

    const event = await this.prisma.event.findFirst({
      where: { id, churchId: targetChurchId },
      include: {
        church: {
          select: { id: true, name: true, slug: true },
        },
        teams: true,
        games: true,
        registrations: {
          select: { status: true },
        },
        _count: {
          select: { registrations: true, teams: true, games: true },
        },
      },
    });

    if (!event) {
      throw new NotFoundException(`Event with ID "${id}" not found`);
    }

    const hasAdminRole =
      typeof userOrChurchId === 'string' ||
      user?.roles?.some((role) =>
        ['SUPER_ADMIN', 'ADMIN', 'COORDINATOR'].includes(role),
      );

    if (!hasAdminRole && event.status !== EventStatus.PUBLISHED) {
      throw new NotFoundException(`Event with ID "${id}" not found`);
    }

    const { _count, registrations, ...rest } = event;
    const registeredCount = _count?.registrations ?? 0;
    const checkedInCount = registrations
      ? registrations.filter((r) => r.status === RegistrationStatus.CHECKED_IN)
          .length
      : 0;
    const gamesCount = _count?.games ?? rest.games?.length ?? 0;
    const teamsCount = _count?.teams ?? rest.teams?.length ?? 0;

    return {
      ...rest,
      checkedInCount,
      registeredCount,
      gamesCount,
      teamsCount,
    };
  }

  async update(
    id: string,
    updateEventDto: UpdateEventDto,
    userChurchId?: string,
  ) {
    const existing = await this.findOne(id, userChurchId);

    const { startDate, endDate, notify, ...rest } = updateEventDto;

    const effectiveStart = startDate ? new Date(startDate) : existing.startDate;
    const effectiveEnd = endDate ? new Date(endDate) : existing.endDate;

    if (effectiveStart >= effectiveEnd) {
      throw new BadRequestException('startDate must be earlier than endDate');
    }

    if (
      updateEventDto.capacity !== undefined &&
      updateEventDto.capacity !== null
    ) {
      const activeRegistrationsCount = await this.prisma.registration.count({
        where: {
          eventId: id,
          status: { not: RegistrationStatus.CANCELLED },
        },
      });

      if (updateEventDto.capacity < activeRegistrationsCount) {
        throw new BadRequestException(
          `Cannot reduce capacity to ${updateEventDto.capacity} because there are already ${activeRegistrationsCount} active registrations.`,
        );
      }
    }

    const data: Prisma.EventUpdateInput = { ...rest };

    if (startDate) {
      data.startDate = new Date(startDate);
    }
    if (endDate) {
      data.endDate = new Date(endDate);
    }

    const event = await this.prisma.event.update({
      where: { id },
      data,
    });

    if (
      notify &&
      existing.status !== EventStatus.PUBLISHED &&
      event.status === EventStatus.PUBLISHED
    ) {
      await this.announce(event);
    }

    return event;
  }

  async remove(id: string, userChurchId?: string) {
    await this.findOne(id, userChurchId);

    await this.prisma.event.delete({
      where: { id },
    });

    return { message: `Event with ID "${id}" deleted successfully` };
  }

  /**
   * Push a new-event announcement to every subscriber (the events topic is
   * always on). The key is claimed once per event, so it is never sent twice.
   * A failed announcement must never fail the save, so errors are only logged.
   */
  private async announce(event: Event) {
    try {
      const parts = Object.fromEntries(
        new Intl.DateTimeFormat('en-GB', {
          timeZone: 'Africa/Lagos',
          weekday: 'short',
          day: 'numeric',
          month: 'short',
          hour: 'numeric',
          minute: '2-digit',
          hour12: true,
        })
          .formatToParts(event.startDate)
          .map((p) => [p.type, p.value]),
      );
      const when = `${parts.weekday}, ${parts.day} ${parts.month}, ${parts.hour}:${parts.minute} ${String(parts.dayPeriod).toUpperCase()}`;
      const body = [when, event.location?.trim()].filter(Boolean).join(' · ');

      await this.pushTickService.announce({
        churchId: event.churchId,
        key: `event:${event.id}`,
        topic: 'events',
        title: `New event: ${event.title}`,
        body: `${body}. Tap for details.`,
        url: `/events/${event.id}`,
        tag: `event-${event.id}`,
      });
    } catch (err) {
      this.logger.error(`Failed to announce event ${event.id}`, err);
    }
  }
}
