import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { AuthModule } from './auth/auth.module.js';
import { AuthGuard } from './auth/auth.guard.js';
import { RolesGuard } from './auth/roles.guard.js';
import { BuildingsModule } from './buildings/buildings.module.js';
import { CommonModule } from './common/common.module.js';
import { ExpensesModule } from './expenses/expenses.module.js';
import { HealthModule } from './health/health.module.js';
import { JournalModule } from './journal/journal.module.js';
import { PeriodsModule } from './periods/periods.module.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { RequestsModule } from './requests/requests.module.js';
import { BookingModule } from './booking/booking.module.js';
import { InboxModule } from './inbox/inbox.module.js';
import { LobbyModule } from './lobby/lobby.module.js';
import { PollsModule } from './polls/polls.module.js';
import { DuesModule } from './dues/dues.module.js';
import { ContractsModule } from './contracts/contracts.module.js';
import { ParkingModule } from './parking/parking.module.js';
import { KeysModule } from './keys/keys.module.js';
import { ImportsModule } from './imports/imports.module.js';
import { RenovationModule } from './renovation/renovation.module.js';
import { StatementsModule } from './statements/statements.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: ['.env', '../../.env'] }),
    PrismaModule,
    CommonModule,
    AuthModule,
    BuildingsModule,
    PeriodsModule,
    JournalModule,
    ExpensesModule,
    StatementsModule,
    RequestsModule,
    BookingModule,
    InboxModule,
    LobbyModule,
    PollsModule,
    DuesModule,
    ContractsModule,
    ParkingModule,
    RenovationModule,
    KeysModule,
    ImportsModule,
    HealthModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AppModule {}
