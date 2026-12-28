import { Body, Controller, Get, HttpCode, Post, Req, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { IsString, Length, Matches } from 'class-validator';
import { AuthService } from './auth.service.js';
import { CurrentUser, Public } from './decorators.js';
import type { SessionUser } from './auth.service.js';

export const SESSION_COOKIE = 'orosi_session';

class RequestOtpDto {
  @IsString()
  @Matches(/^[+\d\s۰-۹-]{10,16}$/)
  phone!: string;
}

class VerifyOtpDto {
  @IsString()
  @Matches(/^[+\d\s۰-۹-]{10,16}$/)
  phone!: string;

  @IsString()
  @Length(4, 8)
  code!: string;
}

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Post('otp/request')
  @HttpCode(200)
  request(@Body() dto: RequestOtpDto, @Req() req: Request) {
    return this.auth.requestOtp(dto.phone, req.ip);
  }

  @Public()
  @Post('otp/verify')
  @HttpCode(200)
  async verify(@Req() req: Request, @Body() dto: VerifyOtpDto, @Res({ passthrough: true }) res: Response) {
    const { token, user } = await this.auth.verifyOtp(dto.phone, dto.code, process.env.VERCEL && req.get("x-vercel-ip-country") === "IR" ? req.get("x-vercel-ip-country-region") : undefined);
    const days = Number(process.env.JWT_TTL_DAYS ?? 30);
    res.cookie(SESSION_COOKIE, token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.COOKIE_SECURE === 'true',
      path: '/',
      maxAge: days * 24 * 60 * 60 * 1000,
    });
    return { user };
  }

  @Post('logout')
  @HttpCode(204)
  async logout(@CurrentUser() user: SessionUser, @Req() req: Request & { session?: { jti: string; exp: number } }, @Res({ passthrough: true }) res: Response) {
    if (req.session) await this.auth.revoke(req.session, user.id);
    res.clearCookie(SESSION_COOKIE, { path: '/' });
  }

  @Get('me')
  me(@CurrentUser() user: SessionUser, @Req() _req: Request) {
    return this.auth.me(user.id);
  }
}
