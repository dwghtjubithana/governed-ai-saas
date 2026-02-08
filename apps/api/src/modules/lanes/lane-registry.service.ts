import { BadRequestException, Injectable } from '@nestjs/common';
import {
  LaneExecutionProfile,
  LaneRuntimeConfig,
  SUPPORTED_EXECUTION_PROFILES,
  SUPPORTED_RISK_APPETITES,
  SUPPORTED_ENFORCEMENT_MODES,
  SUPPORTED_LANES,
  RiskAppetite,
  RiskEnforcementMode,
  WorkflowLane,
} from './lane.types';

type LaneDefaults = {
  executionProfile: LaneExecutionProfile;
  riskAppetite: RiskAppetite;
  enforcementMode: RiskEnforcementMode;
  riskPolicyVersion: string;
};

@Injectable()
export class LaneRegistryService {
  private readonly defaults: Record<WorkflowLane, LaneDefaults> = {
    trading: {
      executionProfile: 'deterministic',
      riskAppetite: 'moderate',
      enforcementMode: 'enforce',
      riskPolicyVersion: 'trading-v1',
    },
    sports: {
      executionProfile: 'deterministic',
      riskAppetite: 'moderate',
      enforcementMode: 'enforce',
      riskPolicyVersion: 'sports-v1',
    },
  };

  getSupportedLanes(): readonly WorkflowLane[] {
    return SUPPORTED_LANES;
  }

  normalizeLane(value?: string | null): WorkflowLane {
    const lane = value?.trim().toLowerCase();
    if (!lane) {
      return 'trading';
    }

    if (!SUPPORTED_LANES.includes(lane as WorkflowLane)) {
      throw new BadRequestException(
        `Unsupported lane "${value}". Supported lanes: ${SUPPORTED_LANES.join(', ')}`,
      );
    }

    return lane as WorkflowLane;
  }

  buildRuntimeConfig(input: {
    lane?: string | null;
    executionProfile?: string | null;
    riskAppetite?: string | null;
    enforcementMode?: string | null;
    riskPolicyVersion?: string | null;
    domainContext?: Record<string, unknown>;
  }): LaneRuntimeConfig {
    const lane = this.normalizeLane(input.lane);
    const laneDefaults = this.defaults[lane];

    let executionProfile = laneDefaults.executionProfile;
    const requestedProfile = input.executionProfile?.trim().toLowerCase();
    if (requestedProfile) {
      if (
        !SUPPORTED_EXECUTION_PROFILES.includes(
          requestedProfile as LaneExecutionProfile,
        )
      ) {
        throw new BadRequestException(
          `Unsupported execution profile "${input.executionProfile}". Supported profiles: ${SUPPORTED_EXECUTION_PROFILES.join(', ')}`,
        );
      }
      executionProfile = requestedProfile as LaneExecutionProfile;
    }

    let riskAppetite = laneDefaults.riskAppetite;
    const requestedRiskAppetite = input.riskAppetite?.trim().toLowerCase();
    if (requestedRiskAppetite) {
      if (!SUPPORTED_RISK_APPETITES.includes(requestedRiskAppetite as RiskAppetite)) {
        throw new BadRequestException(
          `Unsupported risk appetite "${input.riskAppetite}". Supported values: ${SUPPORTED_RISK_APPETITES.join(', ')}`,
        );
      }
      riskAppetite = requestedRiskAppetite as RiskAppetite;
    }

    let enforcementMode = laneDefaults.enforcementMode;
    const requestedEnforcement = input.enforcementMode?.trim().toLowerCase();
    if (requestedEnforcement) {
      if (
        !SUPPORTED_ENFORCEMENT_MODES.includes(
          requestedEnforcement as RiskEnforcementMode,
        )
      ) {
        throw new BadRequestException(
          `Unsupported enforcement mode "${input.enforcementMode}". Supported values: ${SUPPORTED_ENFORCEMENT_MODES.join(', ')}`,
        );
      }
      enforcementMode = requestedEnforcement as RiskEnforcementMode;
    }

    const riskPolicyVersion =
      input.riskPolicyVersion?.trim() || laneDefaults.riskPolicyVersion;

    return {
      lane,
      executionProfile,
      riskAppetite,
      enforcementMode,
      riskPolicyVersion,
      domainContext: input.domainContext,
    };
  }
}
