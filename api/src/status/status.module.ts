import { Module } from '@nestjs/common';
import { PanelAuthService } from '../auth/panel-auth.service';
import { PanelMailClient } from './mail.client';
import { StatusController } from './status.controller';
import { StatusService } from './status.service';
import { StoreService } from './store.service';

@Module({
  providers: [StoreService, PanelAuthService, PanelMailClient, StatusService],
  controllers: [StatusController],
  exports: [StoreService, PanelAuthService],
})
export class StatusModule {}
