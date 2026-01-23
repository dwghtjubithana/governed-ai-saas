import { IsOptional, IsString, MinLength } from 'class-validator';

export class CreateProjectDto {
  @IsString()
  organizationId: string;

  @IsString()
  @MinLength(2)
  name: string;

  @IsString()
  @MinLength(5)
  intent: string;

  @IsString()
  @IsOptional()
  description?: string;
}
