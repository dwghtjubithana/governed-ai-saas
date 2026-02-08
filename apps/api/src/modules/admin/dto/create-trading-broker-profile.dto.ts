import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';

export class CreateTradingBrokerProfileDto {
  @ApiProperty({ description: 'Organization ID', example: 'org-uuid' })
  @IsUUID()
  @IsNotEmpty()
  organizationId: string;

  @ApiProperty({ description: 'Profile name', example: 'IC Markets EURUSD' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name: string;

  @ApiPropertyOptional({
    description: 'Optional profile description',
    example: 'Primary broker profile for paper trading',
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @ApiPropertyOptional({
    description: 'Set as default profile for organization',
    example: false,
  })
  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;

  @ApiProperty({
    description: 'Trading profile payload',
    example: {
      brokerProfile: {
        symbol: 'EURUSD',
        spreadPips: 1.2,
        minLot: 0.01,
        maxLot: 10,
        lotStep: 0.01,
      },
      riskPolicy: {
        maxSpreadPips: 2,
        maxSlippagePips: 1,
      },
    },
  })
  @IsObject()
  profile: Record<string, unknown>;
}

