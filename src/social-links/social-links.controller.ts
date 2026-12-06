import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import {
  CurrentUser,
  type ActiveUserData,
} from '../common/decorators/current-user.decorator';
import { Public } from '../common/decorators/public.decorator';
import { ResponseMessage } from '../common/decorators/response-message.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import {
  CreateSocialLinkDto,
  UpdateSocialLinkDto,
} from './dto/social-link.dto';
import { SocialLinksService } from './social-links.service';

@ApiTags('Social Links')
@Controller('social-links')
export class SocialLinksController {
  constructor(private readonly socialLinksService: SocialLinksService) {}

  @Public()
  @Get()
  @ResponseMessage('Social links retrieved successfully')
  @ApiOperation({ summary: "List the church's social links (Public)" })
  async findAll(
    @Query('churchId') churchId: string | undefined,
    @Res({ passthrough: true }) res: Response,
    @CurrentUser() user?: ActiveUserData,
  ) {
    res.setHeader('Cache-Control', 'public, max-age=60');
    return this.socialLinksService.findAll(churchId, user);
  }

  @Post()
  @Roles('ADMIN', 'SUPER_ADMIN')
  @ApiBearerAuth()
  @HttpCode(HttpStatus.CREATED)
  @ResponseMessage('Social link created successfully')
  @ApiOperation({
    summary:
      'Add a social link, optionally notifying members with `notify: true` (Admin only)',
  })
  async create(
    @Body() dto: CreateSocialLinkDto,
    @CurrentUser() user: ActiveUserData,
  ) {
    return this.socialLinksService.create(user.churchId, dto);
  }

  @Patch(':id')
  @Roles('ADMIN', 'SUPER_ADMIN')
  @ApiBearerAuth()
  @ResponseMessage('Social link updated successfully')
  @ApiOperation({ summary: 'Update a social link (Admin only)' })
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateSocialLinkDto,
    @CurrentUser() user: ActiveUserData,
  ) {
    return this.socialLinksService.update(id, user.churchId, dto);
  }

  @Delete(':id')
  @Roles('ADMIN', 'SUPER_ADMIN')
  @ApiBearerAuth()
  @ResponseMessage('Social link deleted successfully')
  @ApiOperation({ summary: 'Delete a social link (Admin only)' })
  async remove(@Param('id') id: string, @CurrentUser() user: ActiveUserData) {
    return this.socialLinksService.remove(id, user.churchId);
  }
}
