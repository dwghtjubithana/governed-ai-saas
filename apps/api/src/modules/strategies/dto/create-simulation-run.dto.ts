import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength, IsObject } from 'class-validator';

export class CreateSimulationRunDto {
  @ApiPropertyOptional({
    description: 'Simulation status (queued, running, completed, failed)',
    example: 'running',
    maxLength: 50,
  })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  status?: string;

  @ApiPropertyOptional({
    description: 'Simulation summary',
    example: 'Paper trade sim across 2 weeks',
    maxLength: 4000,
  })
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  summary?: string;

  @ApiPropertyOptional({
    description: 'Simulation metrics payload',
    example: { roi: 0.04, maxDrawdown: 0.06 },
  })
  @IsOptional()
  @IsObject()
  metrics?: Record<string, unknown>;
}
