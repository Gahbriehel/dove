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
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import type { ActiveUserData } from '../common/decorators/current-user.decorator';
import { ResponseMessage } from '../common/decorators/response-message.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { buildCsv, csvFilename, sendCsv } from '../common/utils/csv.util';
import { CreatePersonDto } from './dto/create-person.dto';
import { LinkPeopleDto } from './dto/link-people.dto';
import { PromotePersonDto } from './dto/promote-person.dto';
import { QueryPersonMessagesDto } from './dto/query-person-messages.dto';
import { QueryPersonDto } from './dto/query-person.dto';
import { UpdatePersonDto } from './dto/update-person.dto';
import { PeopleService } from './people.service';

@ApiTags('People')
@ApiBearerAuth()
@Controller('people')
export class PeopleController {
  constructor(private readonly peopleService: PeopleService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ResponseMessage('Person created successfully')
  @ApiOperation({ summary: 'Create a new person record' })
  @ApiResponse({ status: 201, description: 'Person created successfully' })
  @ApiResponse({ status: 400, description: 'Invalid input data' })
  @ApiResponse({ status: 404, description: 'Church not found' })
  @ApiResponse({
    status: 409,
    description:
      'Email or phone already registered to another person (code: CONTACT_ALREADY_REGISTERED). `field` is "email" or "phone" and names which submitted value is taken; it is omitted when unknown. The response never identifies the other person.',
  })
  async create(
    @Body() createPersonDto: CreatePersonDto,
    @CurrentUser('churchId') userChurchId: string,
  ) {
    return this.peopleService.create(createPersonDto, userChurchId);
  }

  @Get()
  @ResponseMessage('List of people retrieved successfully')
  @ApiOperation({ summary: 'List people with pagination and filters' })
  @ApiResponse({
    status: 200,
    description: 'List of people retrieved successfully',
  })
  async findAll(
    @Query() query: QueryPersonDto,
    @CurrentUser('churchId') userChurchId: string,
  ) {
    return this.peopleService.findAll(query, userChurchId);
  }

  @Get('export')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Export people as CSV' })
  @ApiResponse({ status: 200, description: 'CSV file of people' })
  async exportCsv(
    @Query() query: QueryPersonDto,
    @CurrentUser('churchId') userChurchId: string,
    @Res() res: Response,
  ): Promise<void> {
    const people = await this.peopleService.exportAll(query, userChurchId);
    const csv = buildCsv(people, [
      { header: 'ID', value: (r) => r.id },
      { header: 'First Name', value: (r) => r.firstName },
      { header: 'Last Name', value: (r) => r.lastName },
      { header: 'Email', value: (r) => r.email },
      { header: 'Phone', value: (r) => r.phone },
      { header: 'Gender', value: (r) => r.gender },
      { header: 'Membership Status', value: (r) => r.membershipStatus },
      { header: 'Date of Birth', value: (r) => r.dateOfBirth },
      { header: 'Address', value: (r) => r.address },
      { header: 'Events Registered', value: (r) => r.eventsRegisteredCount },
      { header: 'Events Attended', value: (r) => r.eventsAttendedCount },
      { header: 'Church ID', value: (r) => r.churchId },
      { header: 'Created At', value: (r) => r.createdAt },
    ]);
    sendCsv(res, csvFilename('people'), csv);
  }

  @Get(':id/messages')
  @Roles('SUPER_ADMIN', 'ADMIN', 'COORDINATOR')
  @ResponseMessage('Message history retrieved successfully')
  @ApiOperation({
    summary:
      'Timeline of every email, birthday greeting and WhatsApp message sent to a person, newest first',
  })
  @ApiResponse({ status: 404, description: 'Person not found' })
  async getMessages(
    @Param('id') id: string,
    @Query() query: QueryPersonMessagesDto,
    @CurrentUser('churchId') userChurchId: string,
  ) {
    return this.peopleService.getMessages(id, query, userChurchId);
  }

  @Get(':id')
  @ResponseMessage('Person retrieved successfully')
  @ApiOperation({ summary: 'Get a person by ID' })
  @ApiResponse({ status: 200, description: 'Person retrieved successfully' })
  @ApiResponse({ status: 404, description: 'Person not found' })
  async findOne(
    @Param('id') id: string,
    @CurrentUser('churchId') userChurchId: string,
  ) {
    return this.peopleService.findOne(id, userChurchId);
  }

  @Patch(':id')
  @ResponseMessage('Person updated successfully')
  @ApiOperation({ summary: 'Update a person record' })
  @ApiResponse({ status: 200, description: 'Person updated successfully' })
  @ApiResponse({ status: 404, description: 'Person not found' })
  @ApiResponse({
    status: 409,
    description:
      'Email or phone already registered to another person (code: CONTACT_ALREADY_REGISTERED). `field` is "email" or "phone" and names which submitted value is taken; it is omitted when unknown. The response never identifies the other person.',
  })
  async update(
    @Param('id') id: string,
    @Body() updatePersonDto: UpdatePersonDto,
    @CurrentUser('churchId') userChurchId: string,
  ) {
    return this.peopleService.update(id, updatePersonDto, userChurchId);
  }

  @Post(':id/promote')
  @Roles('SUPER_ADMIN', 'ADMIN')
  @HttpCode(HttpStatus.OK)
  @ResponseMessage('Person promoted successfully')
  @ApiOperation({ summary: 'Promote a person to a higher membership status' })
  @ApiResponse({ status: 200, description: 'Person promoted successfully' })
  @ApiResponse({
    status: 400,
    description: 'Incomplete profile or invalid progression',
  })
  @ApiResponse({ status: 404, description: 'Person not found' })
  async promote(
    @Param('id') id: string,
    @Body() promotePersonDto: PromotePersonDto,
    @CurrentUser('churchId') userChurchId: string,
  ) {
    return this.peopleService.promote(id, promotePersonDto, userChurchId);
  }

  @Delete(':id')
  @ResponseMessage('Person deleted successfully')
  @ApiOperation({ summary: 'Delete a person record' })
  @ApiResponse({ status: 200, description: 'Person deleted successfully' })
  @ApiResponse({ status: 404, description: 'Person not found' })
  async remove(
    @Param('id') id: string,
    @CurrentUser('churchId') userChurchId: string,
  ) {
    return this.peopleService.remove(id, userChurchId);
  }

  @Get(':id/relatives')
  @ResponseMessage('Relatives retrieved successfully')
  @ApiOperation({ summary: "Get a person's family links" })
  @ApiResponse({
    status: 200,
    description: 'Relatives retrieved successfully',
  })
  @ApiResponse({ status: 404, description: 'Person not found' })
  async listRelatives(
    @Param('id') id: string,
    @CurrentUser('churchId') userChurchId: string,
  ) {
    return this.peopleService.listRelatives(id, userChurchId);
  }

  @Post(':id/relatives')
  @Roles('SUPER_ADMIN', 'ADMIN')
  @HttpCode(HttpStatus.CREATED)
  @ResponseMessage('Relationship created successfully')
  @ApiOperation({ summary: 'Link two existing people' })
  @ApiResponse({
    status: 201,
    description: 'Relationship created successfully',
  })
  @ApiResponse({
    status: 400,
    description: 'Invalid input or self-linking',
  })
  @ApiResponse({ status: 404, description: 'Person not found' })
  @ApiResponse({
    status: 409,
    description: 'Relationship already exists',
  })
  async linkRelatives(
    @Param('id') id: string,
    @Body() dto: LinkPeopleDto,
    @CurrentUser() user: ActiveUserData,
  ) {
    return this.peopleService.linkRelatives(id, dto, user);
  }

  @Delete(':id/relatives/:relationshipId')
  @Roles('SUPER_ADMIN', 'ADMIN')
  @ResponseMessage('Relationship removed successfully')
  @ApiOperation({ summary: 'Remove a relationship link' })
  @ApiResponse({
    status: 200,
    description: 'Relationship removed successfully',
  })
  @ApiResponse({ status: 404, description: 'Relationship not found' })
  async deleteRelative(
    @Param('id') id: string,
    @Param('relationshipId') relationshipId: string,
    @CurrentUser('churchId') userChurchId: string,
  ) {
    return this.peopleService.deleteRelative(id, relationshipId, userChurchId);
  }
}
