import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength, IsObject } from 'class-validator';

export class CreateStrategyVersionDto {
  @ApiPropertyOptional({
    description: 'Optional label for this version (e.g., v1.1)',
    example: 'v1.1',
    maxLength: 120,
  })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  label?: string;

  @ApiPropertyOptional({
    description: 'Summary of changes for this version',
    example: 'Adjusted SL/TP and tighter spread filter',
    maxLength: 4000,
  })
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  summary?: string;

  @ApiPropertyOptional({
    description: 'Strategy configuration payload for this version',
    example: { symbol: 'XAUUSD', timeframe: 'M5' },
  })
  @IsOptional()
  @IsObject()
  config?: Record<string, unknown>;

  @ApiPropertyOptional({
    description: 'Metrics payload for this version',
    example: { winRate: 0.55, maxDrawdown: 0.07 },
  })
  @IsOptional()
  @IsObject()
  metrics?: Record<string, unknown>;
}
