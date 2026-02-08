import { Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module';
import { LaneRegistryService } from './lane-registry.service';
import { LaneValidationService } from './lane-validation.service';
import { TradingLaneService } from './trading/trading-lane.service';
import { SportsLaneService } from './sports/sports-lane.service';
import { LaneProfileService } from './lane-profile.service';
import { ProfileSchemaValidatorService } from './profile-schema-validator.service';
import { Mt5ConnectorMockService } from './trading/mt5-connector-mock.service';
import { Mt5ConnectorLocalService } from './trading/mt5-connector-local.service';
import { TradingRuntimeService } from './trading/trading-runtime.service';
import { KnowledgePackService } from './knowledge-pack.service';

@Module({
  imports: [PrismaModule],
  providers: [
    LaneRegistryService,
    LaneValidationService,
    LaneProfileService,
    ProfileSchemaValidatorService,
    TradingLaneService,
    SportsLaneService,
    Mt5ConnectorMockService,
    Mt5ConnectorLocalService,
    TradingRuntimeService,
    KnowledgePackService,
  ],
  exports: [
    LaneRegistryService,
    LaneValidationService,
    LaneProfileService,
    ProfileSchemaValidatorService,
    TradingLaneService,
    SportsLaneService,
    TradingRuntimeService,
    KnowledgePackService,
  ],
})
export class LaneModule {}
