import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength, IsObject } from 'class-validator';

export class CreateBacktestRunDto {
  @ApiPropertyOptional({
    description: 'Backtest status (queued, running, completed, failed)',
    example: 'completed',
    maxLength: 50,
  })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  status?: string;

  @ApiPropertyOptional({
    description: 'Backtest summary',
    example: 'TP/SL adjusted, win rate improved',
    maxLength: 4000,
  })
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  summary?: string;

  @ApiPropertyOptional({
    description: 'Backtest metrics payload',
    example: { winRate: 0.55, maxDrawdown: 0.08 },
  })
  @IsOptional()
  @IsObject()
  metrics?: Record<string, unknown>;
}
