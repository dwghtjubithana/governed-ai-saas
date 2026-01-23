import { IsObject, IsOptional, IsString, MaxLength } from 'class-validator';

export class CreateProposalDto {
  @IsString()
  @MaxLength(120)
  title: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  summary?: string;

  @IsOptional()
  @IsObject()
  content?: Record<string, unknown>;
}
