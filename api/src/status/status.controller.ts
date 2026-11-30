import { Body, Controller, Delete, Get, Header, HttpCode, Param, Patch, Post, Put, Query, Req } from '@nestjs/common';
import { Request } from 'express';
import { PanelAuthService } from '../auth/panel-auth.service';
import { IncidentDto, IncidentPatchDto, SettingsDto, SubscribeDto, UpdateDto } from './status.dto';
import { StatusService } from './status.service';

@Controller('api')
export class StatusController {
  constructor(private readonly svc: StatusService, private readonly auth: PanelAuthService) {}

  // ─── Public (sans authentification) ──────────────────────────────────────────

  /** GET /api/public/status — état courant, 90 jours de disponibilité, incidents. Aucune donnée interne. */
  @Get('public/status')
  @Header('Cache-Control', 'public, max-age=5')
  status() {
    return this.svc.publicView();
  }

  // ─── Utilisateur connecté ────────────────────────────────────────────────────

  @Get('me')
  async me(@Req() req: Request) {
    const user = await this.auth.authenticate(req);
    return { email: user.email, admin: user.role === 'ADMIN', subscribed: this.svc.isSubscribed(user.id) };
  }

  @Post('subscribe')
  @HttpCode(200)
  async subscribe(@Req() req: Request, @Body() dto: SubscribeDto) {
    const user = await this.auth.authenticate(req);
    return { subscribed: this.svc.subscribe(user, dto.on) };
  }

  // ─── Administration ──────────────────────────────────────────────────────────

  @Get('admin/overview')
  async overview(@Req() req: Request) {
    await this.auth.requireAdmin(req);
    return this.svc.adminOverview();
  }

  @Get('admin/incidents')
  async list(@Req() req: Request, @Query('status') status?: string, @Query('kind') kind?: string, @Query('q') q?: string, @Query('limit') limit?: string, @Query('offset') offset?: string) {
    await this.auth.requireAdmin(req);
    return this.svc.adminList({ status, kind, q: (typeof q === 'string' ? q.slice(0, 80) : undefined), limit: limit ? Number(limit) : undefined, offset: offset ? Number(offset) : undefined });
  }

  @Post('admin/incidents')
  @HttpCode(200)
  async create(@Req() req: Request, @Body() dto: IncidentDto) {
    const admin = await this.auth.requireAdmin(req);
    return { incident: this.svc.adminCreate(admin.email, dto) };
  }

  @Patch('admin/incidents/:id')
  async patch(@Req() req: Request, @Param('id') id: string, @Body() dto: IncidentPatchDto) {
    await this.auth.requireAdmin(req);
    return { incident: this.svc.adminUpdate(id, dto) };
  }

  @Post('admin/incidents/:id/updates')
  @HttpCode(200)
  async addUpdate(@Req() req: Request, @Param('id') id: string, @Body() dto: UpdateDto) {
    const admin = await this.auth.requireAdmin(req);
    return { incident: this.svc.adminAddUpdate(id, admin.email, dto) };
  }

  @Delete('admin/incidents/:id')
  async remove(@Req() req: Request, @Param('id') id: string) {
    await this.auth.requireAdmin(req);
    this.svc.adminDelete(id);
    return { success: true };
  }

  @Put('admin/settings')
  async settings(@Req() req: Request, @Body() dto: SettingsDto) {
    await this.auth.requireAdmin(req);
    return { settings: this.svc.updateSettings(dto) };
  }

  @Post('admin/test-webhook')
  @HttpCode(200)
  async testWebhook(@Req() req: Request) {
    await this.auth.requireAdmin(req);
    return { success: await this.svc.testWebhook() };
  }

  @Post('admin/probe')
  @HttpCode(200)
  async probe(@Req() req: Request) {
    await this.auth.requireAdmin(req);
    await this.svc.tick();
    return { probe: this.svc.probe };
  }
}
