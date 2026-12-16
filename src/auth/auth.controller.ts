import { Body, Controller, Post } from '@nestjs/common';
import { AuthService } from './auth.service.js';
import { RequestRegistrationCodeDto, VerifyRegistrationCodeDto } from './dto/registration.dto.js';

@Controller('auth/register')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('request-code')
  requestRegistrationCode(@Body() dto: RequestRegistrationCodeDto) {
    return this.authService.requestRegistrationCode(dto);
  }

  @Post('verify')
  verifyRegistrationCode(@Body() dto: VerifyRegistrationCodeDto) {
    return this.authService.verifyRegistrationCode(dto);
  }
}
