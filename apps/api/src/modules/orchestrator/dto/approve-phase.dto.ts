import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, IsNotEmpty, IsOptional } from 'class-validator';

export class ApprovePhaseDto {
  @ApiProperty({
    description: 'The phase to approve',
    example: 'planning',
  })
  @IsString()
  @IsNotEmpty()
  phase: string;

  @ApiPropertyOptional({
    description: 'Optional feedback or notes for the phase',
    example: 'Looks good, but please focus more on mobile responsiveness',
  })
  @IsString()
  @IsOptional()
  feedback?: string;
}
