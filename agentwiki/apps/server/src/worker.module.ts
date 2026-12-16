import { SourceFreshnessModule } from './core/source-freshness/source-freshness.module';
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { DatabaseModule } from './database/database.module';
import { RedisModule } from './database/redis.module';
import { SeamlessUniHubClient } from './core/auth/unihub/seamless-unihub-client';
import { UniHubClient } from './core/auth/unihub/unihub-client';
import { UniHubSessionService } from './core/auth/unihub/unihub-session.service';
import { UniHubManagedKeyService } from './billing/unihub-managed-key.service';
import { IngestQueue } from './knowledge-pipeline/ingest.queue';
import { AssistDocumentWriter } from './assist/assist-document-writer';
import { AssistSessionService } from './assist/assist-session.service';
import { AssistQueue } from './assist/assist.queue';
import { RedisModelHealthStore } from './assist/model-health.store';
import { OpencodeModelCatalog } from './assist/opencode.catalog';
import { readRoutingConfig } from './assist/opencode.config';
import { OpencodeCliRunner } from './assist/opencode.runner';
import { OpencodeModelRouter } from './assist/opencode.router';
import { SourceService } from './knowledge-pipeline/source.service';
import { ReviewService } from './review/review.service';
import { SearchCoreModule } from './core/search/search-core.module';
import { CollaborationModule } from './core/collaboration/collaboration.module';
import { SyncModule } from './core/sync/sync.module';
import { KnowledgeGraphModule } from './knowledge-graph/knowledge-graph.module';
import { RunEventStore } from './collaboration-workflows/run-event.store';
import { CollaborationEventsService } from './collaboration-workflows/collaboration-events.service';
import { RecoveryWorker } from './collaboration-workflows/recovery.worker';
import { AttachmentCleanupWorker } from './attachments/attachment-cleanup.worker';
import { AttachmentStorageModule } from './attachments/attachment-storage.module';
import { ContentTreeService } from './content-tree/content-tree.service';
import { PagePublicationService } from './review/page-publication.service';
import { PageResultService } from './collaboration-workflows/page-result.service';
import { TemplateEffectsService } from './page-templates/template-effects.service';

@Module({
  imports: [SourceFreshnessModule, ConfigModule.forRoot({ isGlobal: true }), DatabaseModule, RedisModule, SearchCoreModule, CollaborationModule, SyncModule, KnowledgeGraphModule, AttachmentStorageModule],
  providers: [
    SeamlessUniHubClient,
    UniHubClient,
    UniHubSessionService,
    UniHubManagedKeyService,
    { provide: 'UNIHUB_ASSIST_PROVIDER_RESOLVER', useExisting: UniHubManagedKeyService },
    ContentTreeService,
    PagePublicationService,
    PageResultService,
    ReviewService,
    SourceService,
    IngestQueue,
    AssistQueue,
    AssistSessionService,
    AssistDocumentWriter,
    OpencodeCliRunner,
    {
      provide: OpencodeModelCatalog,
      useFactory: (runner: OpencodeCliRunner, config: ConfigService) => (
        new OpencodeModelCatalog(runner, readRoutingConfig(config))
      ),
      inject: [OpencodeCliRunner, ConfigService],
    },
    RedisModelHealthStore,
    { provide: 'MODEL_HEALTH_STORE', useExisting: RedisModelHealthStore },
    OpencodeModelRouter,
    RunEventStore,
    CollaborationEventsService,
    RecoveryWorker,
    AttachmentCleanupWorker,
    TemplateEffectsService,
    { provide: 'OPENCODE_RUNNER', useExisting: OpencodeModelRouter },
  ],
})
export class WorkerModule {}
