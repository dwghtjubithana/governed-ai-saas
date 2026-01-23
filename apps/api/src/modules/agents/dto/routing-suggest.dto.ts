import { IsString, MinLength } from 'class-validator';

export class RoutingSuggestDto {
  @IsString()
  @MinLength(4)
  objective: string;
}
