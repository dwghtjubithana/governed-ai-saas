import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle, SkipThrottle } from '@nestjs/throttler';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';
import { LogoutDto } from './dto/logout.dto';
import { RefreshDto } from './dto/refresh.dto';
import { RegisterDto } from './dto/register.dto';

// Skip throttling in development/test for E2E testing
const isProduction = process.env.NODE_ENV === 'production';

@ApiTags('auth')
@Controller('api/v1/auth')
@SkipThrottle({ default: !isProduction }) // Skip throttling in non-production
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  // Strict rate limit: 5 registrations per minute per IP (production only)
  @Post('register')
  @Throttle({ default: { limit: isProduction ? 5 : 100, ttl: 60000 } })
  @ApiOperation({ summary: 'Register a new user' })
  async register(@Body() dto: RegisterDto) {
    return this.authService.register(dto);
  }

  // Strict rate limit: 10 login attempts per minute per IP (production only)
  @Post('login')
  @Throttle({ default: { limit: isProduction ? 10 : 100, ttl: 60000 } })
  @ApiOperation({ summary: 'Login with email and password' })
  @HttpCode(HttpStatus.OK)
  async login(@Body() dto: LoginDto) {
    return this.authService.login(dto);
  }

  @Post('refresh')
  @ApiOperation({ summary: 'Rotate refresh token and issue new access token' })
  @HttpCode(HttpStatus.OK)
  async refresh(@Body() dto: RefreshDto) {
    return this.authService.refresh(dto);
  }

  @Post('logout')
  @ApiOperation({ summary: 'Revoke a refresh token' })
  @HttpCode(HttpStatus.OK)
  async logout(@Body() dto: LogoutDto) {
    return this.authService.logout(dto);
  }

  @Get('me')
  @ApiOperation({ summary: 'Get the current user' })
  @ApiBearerAuth()
  async me(@Headers('authorization') authHeader?: string) {
    return this.authService.authenticate(authHeader);
  }
}
