import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsNumber, IsObject, IsOptional, IsUUID, Max, Min } from 'class-validator';

export class UpdatePortfolioItemDto {
  @ApiPropertyOptional({
    description: 'Strategy version ID to add (for create)',
    example: '123e4567-e89b-12d3-a456-426614174001',
  })
  @IsOptional()
  @IsUUID()
  strategyVersionId?: string;

  @ApiPropertyOptional({
    description: 'Weight for allocation',
    example: 1,
  })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(1000)
  weight?: number;

  @ApiPropertyOptional({
    description: 'Rules payload for this strategy in the portfolio',
    example: { session: 'london', maxSpreadPips: 2 },
  })
  @IsOptional()
  @IsObject()
  rules?: Record<string, unknown>;

  @ApiPropertyOptional({
    description: 'Whether this strategy is active in the portfolio',
    example: true,
  })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
