import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsDateString, IsOptional, IsString } from 'class-validator';

export class EnableMaintenanceModeDto {
  @ApiPropertyOptional({ description: 'Message to display during maintenance' })
  @IsOptional()
  @IsString()
  message?: string;

  @ApiPropertyOptional({
    description: 'Expected end time of maintenance (ISO 8601)',
  })
  @IsOptional()
  @IsDateString()
  endTime?: string;
}

export class UpdateSystemSettingsDto {
  @ApiPropertyOptional({ description: 'Allow new user registrations' })
  @IsOptional()
  @IsBoolean()
  allowNewRegistrations?: boolean;

  @ApiPropertyOptional({ description: 'Allow new organization creation' })
  @IsOptional()
  @IsBoolean()
  allowNewOrganizations?: boolean;
}
