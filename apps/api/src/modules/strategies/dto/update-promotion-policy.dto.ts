import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsObject } from 'class-validator';

export class UpdatePromotionPolicyDto {
  @ApiPropertyOptional({
    description: 'Promotion policy JSON payload',
    example: { minSampleSize: 50, minWinRate: 0.52, maxDrawdown: 0.15, minRoi: 0.02 },
  })
  @IsOptional()
  @IsObject()
  policy?: Record<string, unknown>;
}
