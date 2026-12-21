import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { MatchesModule } from './matches/matches.module';
import { SearchModule } from './search/search.module';
import { NewsModule } from './news/news.module';
import { TeamsModule } from './teams/teams.module';
import { HistoryModule } from './history/history.module';
import { PlayersModule } from './players/players.module';
import { UserModule } from './user/user.module';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { VenuesModule } from './venues/venues.module';
import { PointsTableModule } from './points-table/points-table.module';
import { TeamEntity } from './teams/entitites/teams.entity';
import { MatchEntity } from './matches/entities/matches.entity';
import { HistoricalMatchEntity } from './history/entities/history.entity';
import { TournamentEntity } from './history/entities/tournament.entity';
import { QualifiedTeamEntity } from './points-table/entities/qualified-team.entity';
import { ScheduleModule } from '@nestjs/schedule';
import { NotificationModule } from './notification/notification.module';
import { FirebaseModule } from './firebase/firebase.module';
import { HealthModule } from './health/health.module';
import { TournamentsModule } from './tournaments/tournaments.module';
import { FootballModule } from './football/football.module';
import { PaymentsModule } from './payments/payments.module';
import { databaseSsl } from './common/database-ssl';

@Module({
  imports: [
    FootballModule,
    PaymentsModule,
    TournamentsModule,
    MatchesModule,
    SearchModule,
    NewsModule,
    TeamsModule,
    HistoryModule,
    PlayersModule,
    UserModule,
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath:
        process.env.NODE_ENV === 'production' ? '.env' : ['.env.local', '.env'],
    }),
    ScheduleModule.forRoot(),
    TypeOrmModule.forRoot({
      type: 'postgres',
      url: process.env.DATABASE_URL,
      entities: [
        TeamEntity,
        MatchEntity,
        HistoricalMatchEntity,
        TournamentEntity,
        QualifiedTeamEntity,
      ],
      autoLoadEntities: true,
      synchronize: false,
      ssl: databaseSsl(),
    }),
    VenuesModule,
    PointsTableModule,
    NotificationModule,
    FirebaseModule,
    HealthModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
