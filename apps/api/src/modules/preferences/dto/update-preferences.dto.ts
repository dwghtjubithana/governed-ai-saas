import {
  IsArray,
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';
import { DocumentationLevel, ExplanationDetail } from '@prisma/client';

export class UpdatePreferencesDto {
  @IsEnum(ExplanationDetail)
  @IsOptional()
  explanationDetail?: ExplanationDetail;

  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  preferredLanguages?: string[];

  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  preferredFrameworks?: string[];

  @IsNumber()
  @Min(0)
  @Max(1)
  @IsOptional()
  qualityVsSpeed?: number;

  @IsEnum(DocumentationLevel)
  @IsOptional()
  documentationLevel?: DocumentationLevel;
}
