import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  IsObject,
} from 'class-validator';

export class CreateStrategyDto {
  @ApiProperty({
    description: 'Organization ID owning the strategy',
    example: '123e4567-e89b-12d3-a456-426614174001',
  })
  @IsUUID()
  @IsNotEmpty()
  organizationId: string;

  @ApiProperty({
    description: 'Strategy name',
    example: 'XAUUSD Scalper Base',
    maxLength: 200,
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  name: string;

  @ApiPropertyOptional({
    description: 'Strategy description',
    example: 'Baseline scalping strategy for XAUUSD',
    maxLength: 2000,
  })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @ApiProperty({
    description: 'Lane for this strategy (trading or sports)',
    example: 'trading',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(32)
  lane: string;

  @ApiPropertyOptional({
    description: 'Initial strategy configuration payload',
    example: { symbol: 'XAUUSD', timeframe: 'M5' },
  })
  @IsOptional()
  @IsObject()
  config?: Record<string, unknown>;

  @ApiPropertyOptional({
    description: 'Initial metrics payload (empty if unknown)',
    example: { winRate: 0.52, maxDrawdown: 0.08 },
  })
  @IsOptional()
  @IsObject()
  metrics?: Record<string, unknown>;
}
