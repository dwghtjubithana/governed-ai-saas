import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';
import { ProposalStatus } from '@prisma/client';

export class ReviewProposalDto {
  @IsEnum(ProposalStatus)
  status: ProposalStatus;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}
