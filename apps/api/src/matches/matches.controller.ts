import { Controller, Get, Headers, Ip, Param, Post } from '@nestjs/common';
import { MatchesService } from './matches.service';
import { assertAdminSecret } from '../common/admin-auth';
import { assertRateLimit } from '../common/rate-limit';

@Controller('matches')
export class MatchesController {
  constructor(private readonly matchesService: MatchesService) {}

  @Get()
  getMatches() {
    return this.matchesService.findAll();
  }

  @Get('qualifier-matches')
  getQualifierMatches() {
    return this.matchesService.findAllQualifierMatches();
  }

  @Post('sync')
  async syncMatches(
    @Ip() ip: string,
    @Headers() headers: Record<string, string | string[] | undefined>,
  ) {
    assertRateLimit('admin', ip, 10);
    assertAdminSecret(headers);
    await this.matchesService.syncMatchesToDb();
    return { ok: true, syncedAt: new Date().toISOString() };
  }

  @Get(':matchId')
  getMatchDetails(@Param('matchId') matchId: string) {
    return this.matchesService.findOne(matchId);
  }
}
