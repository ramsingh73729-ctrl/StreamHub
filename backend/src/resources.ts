import { Injectable, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import Redis from 'ioredis';
import { parseConfig } from './config';
@Injectable()
export class Resources implements OnModuleInit, OnModuleDestroy {
  readonly prisma = new PrismaClient();
  readonly redis = new Redis(parseConfig(process.env).REDIS_URL, {lazyConnect:true, maxRetriesPerRequest:1, enableOfflineQueue:false});
  async onModuleInit(): Promise<void> { await this.prisma.$connect(); await this.redis.connect(); }
  async onModuleDestroy(): Promise<void> { await this.prisma.$disconnect(); await this.redis.quit(); }
}
