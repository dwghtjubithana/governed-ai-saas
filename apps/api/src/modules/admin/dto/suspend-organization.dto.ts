import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, MinLength } from 'class-validator';

export class SuspendOrganizationDto {
  @ApiProperty({ description: 'Reason for suspension (required for audit)' })
  @IsString()
  @IsNotEmpty()
  @MinLength(10, { message: 'Reason must be at least 10 characters' })
  reason: string;
}

export class BanOrganizationDto {
  @ApiProperty({ description: 'Reason for ban (required for audit)' })
  @IsString()
  @IsNotEmpty()
  @MinLength(10, { message: 'Reason must be at least 10 characters' })
  reason: string;
}
