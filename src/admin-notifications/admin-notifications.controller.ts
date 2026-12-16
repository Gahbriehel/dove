import { Body, Controller, Get, Param, Patch, Query } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { ResponseMessage } from '../common/decorators/response-message.decorator';
import { AdminNotificationsService } from './admin-notifications.service';
import { QueryAdminNotificationsDto } from './dto/query-admin-notifications.dto';
import { UpdateNotificationPreferencesDto } from './dto/update-notification-preferences.dto';

/**
 * In-app notifications for admin users. Every endpoint only ever reads or
 * changes the signed-in user's own notifications, and any admin role may use it.
 */
@ApiTags('Admin Notifications')
@ApiBearerAuth()
@Controller('admin-notifications')
export class AdminNotificationsController {
  constructor(private readonly service: AdminNotificationsService) {}

  @Get()
  @ResponseMessage('Notifications retrieved successfully')
  @ApiOperation({ summary: "List the signed-in user's notifications" })
  async findAll(
    @CurrentUser('sub') userId: string,
    @Query() query: QueryAdminNotificationsDto,
  ) {
    return this.service.findAll(userId, query);
  }

  @Get('unread-count')
  @ResponseMessage('Unread count retrieved successfully')
  @ApiOperation({ summary: "Count the signed-in user's unread notifications" })
  async unreadCount(@CurrentUser('sub') userId: string) {
    return this.service.unreadCount(userId);
  }

  @Get('preferences')
  @ResponseMessage('Notification preferences retrieved successfully')
  @ApiOperation({
    summary: "Get the signed-in user's notification preferences",
  })
  async getPreferences(@CurrentUser('sub') userId: string) {
    return this.service.getPreferences(userId);
  }

  @Patch('preferences')
  @ResponseMessage('Notification preferences updated successfully')
  @ApiOperation({
    summary: "Update the signed-in user's notification preferences",
  })
  async updatePreferences(
    @CurrentUser('sub') userId: string,
    @Body() dto: UpdateNotificationPreferencesDto,
  ) {
    return this.service.updatePreferences(userId, dto);
  }

  @Patch('read-all')
  @ResponseMessage('All notifications marked as read')
  @ApiOperation({ summary: "Mark all the signed-in user's notifications read" })
  async markAllRead(@CurrentUser('sub') userId: string) {
    return this.service.markAllRead(userId);
  }

  @Patch(':id/read')
  @ResponseMessage('Notification marked as read')
  @ApiOperation({ summary: 'Mark one notification read (idempotent)' })
  @ApiResponse({ status: 404, description: 'Notification not found' })
  async markRead(@CurrentUser('sub') userId: string, @Param('id') id: string) {
    return this.service.markRead(userId, id);
  }
}
