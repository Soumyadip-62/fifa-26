import { Body, Controller, Headers, Ip, Post } from '@nestjs/common';
import { NotificationService } from './notification.service';
import { assertAdminSecret } from '../common/admin-auth';
import { assertRateLimit } from '../common/rate-limit';

@Controller('notification')
export class NotificationController {
  constructor(private readonly notificationService: NotificationService) {}

  @Post('subscribe')
  subscribe(
    @Ip() ip: string,
    @Body()
    body: {
      fcmToken: string;
      preferences?: {
        favoriteTeams?: string[];
        kickoff30?: boolean;
        kickoff10?: boolean;
        finalScore?: boolean;
        qualification?: boolean;
      };
    },
  ) {
    assertRateLimit('notification-subscribe', ip, 10);
    return this.notificationService.subcribe(body?.fcmToken, body?.preferences);
  }

  @Post('test')
  send(
    @Ip() ip: string,
    @Headers() headers: Record<string, string | string[] | undefined>,
    @Body()
    body: {
      token: string;
    },
  ) {
    assertRateLimit('admin', ip, 10);
    assertAdminSecret(headers);
    return this.notificationService.sendTest(body.token);
  }

  @Post('test/today-matches')
  sendTodayMatchesTest(
    @Ip() ip: string,
    @Headers() headers: Record<string, string | string[] | undefined>,
  ) {
    assertRateLimit('admin', ip, 10);
    assertAdminSecret(headers);
    return this.notificationService.sendTodayMatchNotificationsForTesting();
  }

  @Post('test/device')
  sendDeviceTests(
    @Ip() ip: string,
    @Headers() headers: Record<string, string | string[] | undefined>,
    @Body()
    body: {
      token: string;
      type?: 'kickoff30' | 'kickoff10' | 'finalScore' | 'qualification';
    },
  ) {
    assertRateLimit('admin', ip, 10);
    assertAdminSecret(headers);
    return this.notificationService.sendDeviceTestNotifications(
      body.token,
      body.type,
    );
  }
}
