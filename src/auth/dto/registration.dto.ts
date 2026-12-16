import { IsEmail, IsString, Length, MinLength } from 'class-validator';

export class RequestRegistrationCodeDto {
  @IsEmail()
  email!: string;

  @IsString()
  @MinLength(3)
  fullName!: string;

  @IsString()
  @MinLength(8)
  password!: string;
}

export class VerifyRegistrationDto {
  @IsEmail()
  email!: string;

  @IsString()
  @Length(6, 6)
  code!: string;
}
