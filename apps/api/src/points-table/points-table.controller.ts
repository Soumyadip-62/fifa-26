import { Controller, Get, Headers, Ip, Post } from '@nestjs/common';
import { PointsTableService } from './points-table.service';
import { assertAdminSecret } from '../common/admin-auth';
import { assertRateLimit } from '../common/rate-limit';

@Controller('points-table')
export class PointsTableController {
  constructor(private readonly pointsTableService: PointsTableService) {}

  @Get('standings')
  async getStandings() {
    return this.pointsTableService.getStandings();
  }

  @Get('qualified-teams')
  async getQualifiedTeams() {
    return this.pointsTableService.getQualifiedTeams();
  }

  @Post('qualified-teams/sync')
  async syncQualifiedTeams(
    @Ip() ip: string,
    @Headers() headers: Record<string, string | string[] | undefined>,
  ) {
    assertRateLimit('admin', ip, 10);
    assertAdminSecret(headers);
    return this.pointsTableService.syncQualifiedTeams();
  }
}
