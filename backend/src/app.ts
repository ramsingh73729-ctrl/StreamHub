import { Module } from '@nestjs/common';
import { HealthController } from './health';
import { Resources } from './resources';
import { AuthController } from './auth/auth.controller';
import { EmailQueue } from './auth/mail';
import { AuthGuard, RolesGuard } from './auth/guards';
import { GoogleController } from './auth/google.controller';
import { UploadsController } from './uploads/uploads.controller';
import { UploadStorage } from './uploads/storage';
@Module({controllers:[HealthController,AuthController,GoogleController,UploadsController],providers:[Resources,EmailQueue,AuthGuard,RolesGuard,UploadStorage]})
export class AppModule {}
