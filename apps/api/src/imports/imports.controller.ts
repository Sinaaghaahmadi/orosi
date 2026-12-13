import { Body, Controller, Get, Param, Patch, Post, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ArrayMaxSize, IsArray, IsBoolean, IsInt, IsOptional, IsString, Length, Matches, Min, ValidateIf } from 'class-validator';
import type { Response } from 'express';
import type { SessionUser } from '../auth/auth.service.js';
import { CurrentRoles, CurrentUser, Roles } from '../auth/decorators.js';
import type { Role } from '../generated/prisma/enums.js';
import { ImportsService } from './imports.service.js';
import { FIELDS, type Field } from './smart.js';

const FIELD_KEYS = new Set<string>(FIELDS.map((f) => f.key));

class UploadDto {
  @IsString() @Length(1, 200) fileName!: string;
  // ~700 KB of file as base64
  @IsString() @Length(4, 960_000) @Matches(/^[A-Za-z0-9+/=\r\n]+$/) dataBase64!: string;
}

class RemapDto {
  @IsArray() @ArrayMaxSize(40) mapping!: (string | null)[];
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsInt() @Min(0) headerRow?: number | null;
  @IsOptional() @IsBoolean() updateExisting?: boolean;
}

const xlsxHeaders = (res: Response, name: string) => {
  res.setHeader('content-type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('content-disposition', `attachment; filename="orosi.xlsx"; filename*=UTF-8''${encodeURIComponent(name)}`);
  res.setHeader('cache-control', 'no-store');
  res.setHeader('x-content-type-options', 'nosniff');
};

/** Spreadsheet import of units and residents (manager and admin): upload, dry run, remap, commit, report. */
@ApiTags('imports')
@Controller('buildings/:buildingId/imports')
@Roles('MANAGER', 'ADMIN')
export class ImportsController {
  constructor(private readonly imports: ImportsService) {}

  @Get()
  history(@Param('buildingId') b: string) {
    return this.imports.history(b);
  }

  @Get('template')
  template(@Res() res: Response) {
    xlsxHeaders(res, 'orosi-units-template.xlsx');
    res.end(this.imports.template());
  }

  @Post()
  upload(@Param('buildingId') b: string, @Body() dto: UploadDto, @CurrentUser() u: SessionUser) {
    return this.imports.upload(b, u.id, dto);
  }

  @Get(':id')
  view(@Param('buildingId') b: string, @Param('id') id: string) {
    return this.imports.view(id, b);
  }

  @Patch(':id')
  remap(@Param('buildingId') b: string, @Param('id') id: string, @Body() dto: RemapDto) {
    const mapping = dto.mapping.map((m) => (m && FIELD_KEYS.has(m) ? (m as Field) : null));
    return this.imports.remap(id, b, { mapping, headerRow: dto.headerRow, updateExisting: dto.updateExisting });
  }

  @Post(':id/commit')
  commit(@Param('buildingId') b: string, @Param('id') id: string, @CurrentUser() u: SessionUser, @CurrentRoles() roles: Role[]) {
    return this.imports.commit(id, b, u.id, roles);
  }

  @Post(':id/discard')
  discard(@Param('buildingId') b: string, @Param('id') id: string, @CurrentUser() u: SessionUser) {
    return this.imports.discard(id, b, u.id);
  }

  @Get(':id/report')
  async report(@Param('buildingId') b: string, @Param('id') id: string, @Res() res: Response) {
    const r = await this.imports.report(id, b);
    xlsxHeaders(res, r.name);
    res.end(r.data);
  }
}
