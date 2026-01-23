import { IsString, MinLength } from 'class-validator';

export class CreateTurnDto {
  @IsString()
  @MinLength(5)
  objective: string;
}
