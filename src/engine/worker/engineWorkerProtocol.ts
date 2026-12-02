import type {
  BranchDefinition,
  CampaignPackRegistryEntry,
  EntityRegistriesBundle,
  RulerPeriod,
  SyncManifest,
  TimelineDataFile,
} from '../../types/timeline';
import type {
  SerializableCommandSearchIndex,
  SerializableEnrichedEvent,
  SerializablePersonDossierIndex,
  TimelinePrebuiltSnapshot,
} from './engineSerialization.ts';

export interface ComputeRepositoryArtifactsPayload {
  revisionKey: string;
  manifest: SyncManifest;
  filesMap: Record<string, TimelineDataFile>;
  campaignPacks: CampaignPackRegistryEntry[];
  activeCampaignId: string | null;
  computePersonIndex: boolean;
  computeSearchIndex: boolean;
  prebuiltSnapshot?: TimelinePrebuiltSnapshot | null;
  entityRegistries?: EntityRegistriesBundle | null;
}

export interface ComputeRepositoryArtifactsResult {
  revisionKey: string;
  branches: BranchDefinition[];
  rulers: RulerPeriod[];
  enrichedEvents: SerializableEnrichedEvent[];
  timelineBounds: { minYear: number; maxYear: number };
  usedPrebuilt: boolean;
  personIndex: SerializablePersonDossierIndex | null;
  searchIndex: SerializableCommandSearchIndex | null;
}

export interface ComputeSecondaryIndexesPayload {
  revisionKey: string;
  activeCampaignId: string | null;
  campaignPacks: CampaignPackRegistryEntry[];
  computePersonIndex: boolean;
  computeSearchIndex: boolean;
  /** Резервные входные данные на случай перезапуска воркера или fallback без кэша */
  fallbackManifest?: SyncManifest;
  fallbackFilesMap?: Record<string, TimelineDataFile>;
  entityRegistries?: EntityRegistriesBundle | null;
}

export interface ComputeSecondaryIndexesResult {
  revisionKey: string;
  personIndex: SerializablePersonDossierIndex | null;
  searchIndex: SerializableCommandSearchIndex | null;
}

export type EngineWorkerRequest =
  | {
      id: number;
      type: 'computeRepositoryArtifacts';
      payload: ComputeRepositoryArtifactsPayload;
    }
  | {
      id: number;
      type: 'computeSecondaryIndexes';
      payload: ComputeSecondaryIndexesPayload;
    };

export type EngineWorkerResponse =
  | {
      id: number;
      type: 'computeRepositoryArtifacts';
      ok: true;
      result: ComputeRepositoryArtifactsResult;
    }
  | {
      id: number;
      type: 'computeSecondaryIndexes';
      ok: true;
      result: ComputeSecondaryIndexesResult;
    }
  | {
      id: number;
      type: EngineWorkerRequest['type'];
      ok: false;
      error: string;
    };
