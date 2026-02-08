import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, IsObject, MaxLength } from 'class-validator';

export class CreateDeploymentDto {
  @ApiPropertyOptional({
    description: 'Deployment mode: paper or live',
    example: 'paper',
  })
  @IsOptional()
  @IsString()
  @MaxLength(16)
  mode?: string;

  @ApiPropertyOptional({
    description: 'Deployment config payload',
    example: { account: 'paper', riskAppetite: 'moderate' },
  })
  @IsOptional()
  @IsObject()
  config?: Record<string, unknown>;
}
