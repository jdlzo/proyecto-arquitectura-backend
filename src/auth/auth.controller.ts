import { Body, Controller, Post } from '@nestjs/common';
import { AuthService } from './auth.service.js';
import { ForgotPasswordDto, ResetPasswordDto, VerifyResetCodeDto } from './dto/password-reset.dto.js';
import { RequestRegistrationCodeDto, VerifyRegistrationCodeDto } from './dto/registration.dto.js';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('register/request-code')
  requestRegistrationCode(@Body() dto: RequestRegistrationCodeDto) {
    return this.authService.requestRegistrationCode(dto);
  }

  @Post('register/verify')
  verifyRegistrationCode(@Body() dto: VerifyRegistrationCodeDto) {
    return this.authService.verifyRegistrationCode(dto);
  }

  @Post('forgot-password')
  forgotPassword(@Body() dto: ForgotPasswordDto) {
    return this.authService.forgotPassword(dto);
  }

  @Post('verify-reset-code')
  verifyResetCode(@Body() dto: VerifyResetCodeDto) {
    return this.authService.verifyResetCode(dto);
  }

  @Post('reset-password')
  resetPassword(@Body() dto: ResetPasswordDto) {
    return this.authService.resetPassword(dto);
  }
}
