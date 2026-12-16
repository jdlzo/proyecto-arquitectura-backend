import { Body, Controller, Post } from '@nestjs/common';
import { AuthService } from './auth.service.js';
import { ForgotPasswordDto, ResetPasswordDto, VerifyResetCodeDto } from './dto/password-reset.dto.js';
import { RequestRegistrationCodeDto, VerifyRegistrationDto } from './dto/registration.dto.js';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('forgot-password')
  async forgotPassword(@Body() dto: ForgotPasswordDto) {
    return await this.authService.forgotPassword(dto);
  }

  @Post('verify-reset-code')
  async verifyResetCode(@Body() dto: VerifyResetCodeDto) {
    return await this.authService.verifyResetCode(dto);
  }

  @Post('reset-password')
  async resetPassword(@Body() dto: ResetPasswordDto) {
    return await this.authService.resetPassword(dto);
  }

  @Post('register/request-code')
  async requestRegistrationCode(@Body() dto: RequestRegistrationCodeDto) {
    return await this.authService.requestRegistrationCode(dto);
  }

  @Post('register/verify')
  async verifyRegistrationCode(@Body() dto: VerifyRegistrationDto) {
    return await this.authService.verifyRegistrationCode(dto);
  }
}
