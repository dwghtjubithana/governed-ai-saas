import {
  IsEnum,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';
import { FeedbackCategory } from '@prisma/client';

export class CreateFeedbackDto {
  @IsInt()
  @Min(1)
  @Max(5)
  rating: number;

  @IsEnum(FeedbackCategory)
  category: FeedbackCategory;

  @IsString()
  @IsOptional()
  comment?: string;

  @IsObject()
  @IsOptional()
  metadata?: Record<string, unknown>;
}
